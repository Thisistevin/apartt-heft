import { useCallback, useEffect, useRef, useState } from 'react'
import type { ConflictChoice, ConflictInfo, ConflictResolution } from '@shared/sync'
import type { GitStatus } from '@shared/types'
import type { Ui } from '../components/ui/UiProvider'
import { currentDevice } from './device'
import { flushAll } from './docStore'
import { errMessage } from './errors'
import { KEYS, loadJson, saveJson } from './storage'

const CHECK_INTERVAL_MS = 15_000
const AUTO_SYNC_MS = 30_000

interface Deps {
  root: string | null
  /** arquivo aberto na aba ativa */
  active: string | null
  refreshGit: () => Promise<GitStatus | null>
  reloadTree: () => Promise<void>
  clearLog: () => void
  showLog: () => void
  /** o vault ainda não tem remote */
  onPublish: () => void
  ui: Ui
}

/** Perguntas em andamento: uma por vez; nada é enviado antes da última resposta. */
interface Queue {
  items: ConflictInfo[]
  index: number
  answers: ConflictResolution[]
}

export interface SyncApi {
  syncing: boolean
  /** conflitos conhecidos, inclusive os adiados */
  conflictCount: number
  question: { conflict: ConflictInfo; position: number; total: number } | null
  /** sync pedido pelo usuário */
  run: () => Promise<void>
  answer: (choice: ConflictChoice) => void
  postpone: () => void
  autoSync: boolean
  setAutoSync: (on: boolean) => void
}

const conflictKey = (c: ConflictInfo): string => `${c.path}\0${c.remoteSha}`

/** Checagem do GitHub, perguntas de conflito e envio (manual e automático) do vault aberto. */
export function useSync(deps: Deps): SyncApi {
  const { root, active } = deps
  const live = useRef(deps)
  live.current = deps

  const [syncing, setSyncing] = useState(false)
  const [known, setKnown] = useState<ConflictInfo[]>([])
  const [queue, setQueueState] = useState<Queue | null>(null)
  const [autoSync, setAutoState] = useState(false)

  const busy = useRef(false)
  const queueRef = useRef<Queue | null>(null)
  const postponed = useRef(new Set<string>())
  const lastCheck = useRef(0)
  const checkTimer = useRef<number | undefined>(undefined)
  const autoTimer = useRef<number | undefined>(undefined)
  const autoFailed = useRef(false)

  const setQueue = useCallback((q: Queue | null) => {
    queueRef.current = q
    setQueueState(q)
  }, [])

  /** Pergunta sobre todos os conflitos, começando pelo arquivo aberto. */
  const ask = useCallback(
    (conflicts: ConflictInfo[], answers: ConflictResolution[]) => {
      const first = live.current.active
      const items = [...conflicts].sort((a, b) => Number(b.path === first) - Number(a.path === first))
      setQueue({ items, index: 0, answers })
    },
    [setQueue]
  )

  const setAutoSync = useCallback((on: boolean) => {
    const at = live.current.root
    if (!at) return
    saveJson(KEYS.autoSync(at), on)
    setAutoState(on)
  }, [])

  const send = useCallback(
    async (resolutions: ConflictResolution[], auto: boolean): Promise<void> => {
      const { root: at, ui } = live.current
      if (!at || busy.current) return
      busy.current = true
      setSyncing(true)
      window.clearTimeout(autoTimer.current)
      autoTimer.current = undefined
      if (!auto) live.current.clearLog()

      const fail = (message: string): void => {
        // o envio automático avisa só na primeira falha seguida
        if (auto && autoFailed.current) return
        autoFailed.current = auto
        ui.toast(message, 'error', { action: { label: 'Ver log', onClick: () => live.current.showLog() } })
      }
      try {
        await flushAll()
        if (live.current.root !== at) return
        const r = await window.heft.sync({ root: at, device: currentDevice(), resolutions })
        if (live.current.root !== at) return
        lastCheck.current = Date.now()
        if (r.conflicts?.length) {
          const open = new Set(r.conflicts.map((c) => c.path))
          if (!auto) ask(r.conflicts, resolutions.filter((x) => !open.has(x.path)))
          setKnown(r.conflicts)
          return
        }
        if (!r.ok) {
          fail(r.message || 'Falha na sincronização.')
          return
        }
        setKnown([])
        autoFailed.current = false
        if (auto) return
        ui.toast(r.message || 'Sincronizado.', 'success')
        if (!loadJson(KEYS.autoSync(at), false) && !loadJson(KEYS.autoSyncOffered(at), false)) {
          saveJson(KEYS.autoSyncOffered(at), true)
          ui.toast('Enviar as alterações deste vault automaticamente?', 'info', {
            ms: 12_000,
            action: { label: 'Ligar', onClick: () => live.current.root === at && setAutoSync(true) }
          })
        }
      } catch (e) {
        fail(`Falha na sincronização: ${errMessage(e)}`)
      } finally {
        busy.current = false
        setSyncing(false)
        void live.current.refreshGit()
        void live.current.reloadTree()
      }
    },
    [ask, setAutoSync]
  )

  const run = useCallback(async () => {
    const at = live.current.root
    if (!at || busy.current || queueRef.current) return
    const st = await live.current.refreshGit()
    if (live.current.root !== at) return
    if (!st || !st.isRepo || !st.hasRemote) {
      live.current.onPublish()
      return
    }
    postponed.current.clear()
    await send([], false)
  }, [send])

  // ---- checagem em segundo plano ----
  const check = useCallback(async (): Promise<void> => {
    const at = live.current.root
    if (!at) return
    const wait = lastCheck.current + CHECK_INTERVAL_MS - Date.now()
    window.clearTimeout(checkTimer.current)
    if (wait > 0) {
      checkTimer.current = window.setTimeout(() => void check(), wait)
      return
    }
    if (busy.current || queueRef.current) return
    lastCheck.current = Date.now()
    try {
      await flushAll()
      const r = await window.heft.checkRemote()
      // offline é silencioso; um sync que começou nesse meio-tempo já traz a resposta mais nova
      if (!r.ok || live.current.root !== at || busy.current) return
      setKnown(r.conflicts)
      void live.current.refreshGit()
    } catch {
      /* tenta de novo na próxima checagem */
    }
  }, [])

  // ---- envio automático ----
  const runAuto = useCallback(async (): Promise<void> => {
    window.clearTimeout(autoTimer.current)
    autoTimer.current = undefined
    const at = live.current.root
    if (!at) return
    if (busy.current || queueRef.current) {
      autoTimer.current = window.setTimeout(() => void runAuto(), AUTO_SYNC_MS)
      return
    }
    await flushAll()
    const st = await live.current.refreshGit()
    if (live.current.root !== at || !loadJson(KEYS.autoSync(at), false)) return
    if (st?.hasRemote && (st.dirty > 0 || st.ahead > 0)) await send([], true)
  }, [send])

  // o estado é de cada vault: zera ao trocar
  useEffect(() => {
    lastCheck.current = 0
    autoFailed.current = false
    postponed.current.clear()
    setKnown([])
    setQueue(null)
    setAutoState(root ? loadJson<boolean>(KEYS.autoSync(root), false) : false)
    return () => window.clearTimeout(checkTimer.current)
  }, [root, setQueue])

  // ao abrir o vault, ao abrir ou ativar um arquivo e quando a janela ganha foco
  useEffect(() => void check(), [root, active, check])
  useEffect(() => {
    const onFocus = (): void => void check()
    window.addEventListener('focus', onFocus)
    return () => window.removeEventListener('focus', onFocus)
  }, [check])

  // conflito no arquivo aberto: pergunta, a menos que o usuário já tenha adiado essa versão
  useEffect(() => {
    if (queueRef.current) return
    const current = known.find((c) => c.path === active)
    if (current && !postponed.current.has(conflictKey(current))) ask(known, [])
  }, [known, active, ask])

  useEffect(() => {
    if (!root || !autoSync) return
    const schedule = (): void => {
      window.clearTimeout(autoTimer.current)
      autoTimer.current = window.setTimeout(() => void runAuto(), AUTO_SYNC_MS)
    }
    const onBlur = (): void => {
      if (autoTimer.current !== undefined) void runAuto()
    }
    schedule() // pode haver alteração de antes de ligar ou da última vez que o app fechou
    const off = window.heft.onVaultChanged((e) => {
      if (e.kind !== 'rescan') schedule()
    })
    window.addEventListener('blur', onBlur)
    return () => {
      off()
      window.removeEventListener('blur', onBlur)
      window.clearTimeout(autoTimer.current)
      autoTimer.current = undefined
    }
  }, [root, autoSync, runAuto])

  const answer = useCallback(
    (choice: ConflictChoice) => {
      const q = queueRef.current
      if (!q || busy.current) return
      const { path, remoteSha } = q.items[q.index]
      const answers = [...q.answers, { path, choice, remoteSha }]
      if (q.index + 1 < q.items.length) {
        setQueue({ ...q, index: q.index + 1, answers })
        return
      }
      setQueue(null)
      void send(answers, false)
    },
    [send, setQueue]
  )

  const postpone = useCallback(() => {
    const q = queueRef.current
    if (!q) return
    for (const c of q.items) postponed.current.add(conflictKey(c))
    setQueue(null)
    live.current.ui.toast('Conflito adiado: nada foi enviado. Sincronize quando quiser resolver.')
  }, [setQueue])

  return {
    syncing,
    conflictCount: known.length,
    question:
      queue && !syncing
        ? { conflict: queue.items[queue.index], position: queue.index + 1, total: queue.items.length }
        : null,
    run,
    answer,
    postpone,
    autoSync,
    setAutoSync
  }
}
