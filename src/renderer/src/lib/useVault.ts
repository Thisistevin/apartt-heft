import { useCallback, useEffect, useRef, useState } from 'react'
import type { TreeNode, VaultInfo } from '@shared/types'
import type { Ui } from '../components/ui/UiProvider'
import { errMessage } from './errors'
import { flushAll } from './docStore'
import { KEYS, loadJson, saveJson } from './storage'

export interface RecentVault {
  root: string
  name: string
  at: number
}

const MAX_RECENTS = 8

export interface VaultApi {
  vault: VaultInfo | null
  booting: boolean
  recents: RecentVault[]
  /** árvore crua devolvida pelo main */
  rawTree: TreeNode[]
  /** vault para o qual `rawTree` foi carregada com sucesso */
  treeRoot: string | null
  reloadTree: () => Promise<void>
  adopt: (v: VaultInfo) => void
  open: (root: string) => Promise<void>
  openDialog: () => Promise<void>
  createDialog: () => Promise<void>
  close: () => Promise<void>
  removeRecent: (root: string) => void
}

export function useVault(ui: Ui): VaultApi {
  const [vault, setVault] = useState<VaultInfo | null>(null)
  const [booting, setBooting] = useState(true)
  const [recents, setRecents] = useState<RecentVault[]>(() =>
    loadJson<RecentVault[]>(KEYS.recents, []).filter((r) => r && typeof r.root === 'string')
  )
  const [rawTree, setRawTree] = useState<TreeNode[]>([])
  const [treeRoot, setTreeRoot] = useState<string | null>(null)
  const rootRef = useRef<string | null>(null)
  rootRef.current = vault?.root ?? null
  const booted = useRef(false)

  useEffect(() => saveJson(KEYS.recents, recents), [recents])

  const adopt = useCallback((v: VaultInfo) => {
    setVault(v)
    setRecents((prev) =>
      [{ root: v.root, name: v.name, at: Date.now() }, ...prev.filter((r) => r.root !== v.root)].slice(
        0,
        MAX_RECENTS
      )
    )
  }, [])

  const removeRecent = useCallback(
    (root: string) => setRecents((prev) => prev.filter((r) => r.root !== root)),
    []
  )

  const reloadTree = useCallback(async () => {
    const root = rootRef.current
    if (!root) return
    try {
      const t = await window.heft.listTree()
      if (rootRef.current !== root) return
      setRawTree(t)
      setTreeRoot(root)
    } catch (e) {
      ui.toast(`Não foi possível ler a pasta: ${errMessage(e)}`, 'error')
    }
  }, [ui])

  const open = useCallback(
    async (root: string) => {
      await flushAll()
      try {
        const v = await window.heft.openVault(root)
        if (v) adopt(v)
        else {
          removeRecent(root)
          ui.toast('Não foi possível abrir essa pasta.', 'error')
        }
      } catch (e) {
        ui.toast(`Não foi possível abrir a pasta: ${errMessage(e)}`, 'error')
      }
    },
    [adopt, removeRecent, ui]
  )

  const openDialog = useCallback(async () => {
    await flushAll()
    try {
      const v = await window.heft.openVaultDialog()
      if (v) adopt(v)
    } catch (e) {
      ui.toast(`Não foi possível abrir a pasta: ${errMessage(e)}`, 'error')
    }
  }, [adopt, ui])

  const createDialog = useCallback(async () => {
    await flushAll()
    try {
      const v = await window.heft.createVaultDialog()
      if (v) adopt(v)
    } catch (e) {
      ui.toast(`Não foi possível criar o vault: ${errMessage(e)}`, 'error')
    }
  }, [adopt, ui])

  const close = useCallback(async () => {
    await flushAll()
    setVault(null)
  }, [])

  // reabre o último vault ao iniciar
  useEffect(() => {
    if (booted.current) return
    booted.current = true
    void (async () => {
      try {
        let v: VaultInfo | null = null
        try {
          v = await window.heft.getVault()
        } catch {
          v = null
        }
        if (v) adopt(v)
        else if (recents[0]) await open(recents[0].root)
      } finally {
        setBooting(false)
      }
    })()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // recarrega a árvore ao trocar de vault
  const root = vault?.root ?? null
  useEffect(() => {
    setRawTree([])
    setTreeRoot(null)
    if (root) void reloadTree()
  }, [root, reloadTree])

  // ...e quando o disco muda (estrutura; edições de conteúdo não alteram a árvore)
  useEffect(() => {
    let timer: number | undefined
    const off = window.heft.onVaultChanged((e) => {
      if (e.kind === 'change') return
      window.clearTimeout(timer)
      timer = window.setTimeout(() => void reloadTree(), 250)
    })
    return () => {
      off()
      window.clearTimeout(timer)
    }
  }, [reloadTree])

  return {
    vault,
    booting,
    recents,
    rawTree,
    treeRoot,
    reloadTree,
    adopt,
    open,
    openDialog,
    createDialog,
    close,
    removeRecent
  }
}
