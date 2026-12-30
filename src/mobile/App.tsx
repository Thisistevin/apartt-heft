import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useAppearance } from '@renderer/lib/appearance'
import { visibleTree } from '@renderer/lib/paths'
import { errMessage } from '@renderer/lib/errors'
import type { TreeNode } from '@shared/types'
import type { ConflictInfo, ConflictChoice } from '@shared/sync'
import type { EngineState, MobileEngine, MobileVault } from './engine/types'
import { AppContext, type AppContextValue } from './lib/context'
import { useNav, type Route } from './lib/nav'
import { useVisualViewport } from './lib/viewport'
import { flushAll } from './lib/session'
import { conflictKey } from './lib/labels'
import { clearPrefs } from './lib/prefs'
import ConflictSheet from './screens/ConflictSheet'
import Connect from './screens/Connect'
import Repos from './screens/Repos'
import Home from './screens/Home'
import FileScreen from './screens/FileScreen'
import Settings from './screens/Settings'

type Boot = 'loading' | 'ready' | { error: string }

export default function App({ engine }: { engine: MobileEngine }): React.JSX.Element {
  const appearance = useAppearance()
  const nav = useNav()
  useVisualViewport()

  const [boot, setBoot] = useState<Boot>('loading')
  const [signedIn, setSignedIn] = useState(false)
  const [vault, setVault] = useState<MobileVault | null>(null)
  const [tree, setTree] = useState<TreeNode[]>([])
  const [state, setState] = useState<EngineState>(() => ({ phase: 'idle', pending: 0, conflicts: [] }))
  const [message, setMessage] = useState<{ id: number; text: string } | null>(null)
  /** conflitos que o usuário fechou: não voltam a abrir sozinhos */
  const [postponed, setPostponed] = useState<Set<string>>(() => new Set())
  const [resolving, setResolving] = useState(false)
  const vaultRef = useRef(vault)
  vaultRef.current = vault
  const seq = useRef(0)

  const toast = useCallback((text: string) => setMessage({ id: ++seq.current, text }), [])

  useEffect(() => {
    if (!message) return
    const timer = setTimeout(() => setMessage(null), 5000)
    return () => clearTimeout(timer)
  }, [message])

  const refreshTree = useCallback(async () => {
    if (!vaultRef.current) return setTree([])
    try {
      setTree(visibleTree(await engine.listTree()))
    } catch (e) {
      toast(errMessage(e))
    }
  }, [engine, toast])

  const sync = useCallback(async () => {
    if (!vaultRef.current) return
    await flushAll()
    setState(await engine.sync())
    await refreshTree()
  }, [engine, refreshTree])

  useEffect(() => {
    const offState = engine.onState(setState)
    const offFiles = engine.onFilesChanged(() => void refreshTree())
    engine
      .init()
      .then(({ account, vault: saved }) => {
        setSignedIn(!!account)
        vaultRef.current = account ? saved : null
        setVault(vaultRef.current)
        setState(engine.state())
        setBoot('ready')
        void refreshTree().then(sync)
      })
      .catch((e: unknown) => setBoot({ error: errMessage(e) }))
    return () => {
      offState()
      offFiles()
    }
  }, [engine, refreshTree, sync])

  // ao esconder grava o que está pendente; ao voltar (ou ficar online) confere o GitHub
  useEffect(() => {
    const onVisibility = (): void => void (document.visibilityState === 'hidden' ? flushAll() : sync())
    const onHide = (): void => void flushAll()
    const onOnline = (): void => void sync()
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('pagehide', onHide)
    window.addEventListener('online', onOnline)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('pagehide', onHide)
      window.removeEventListener('online', onOnline)
    }
  }, [sync])

  // a barra de status do iOS segue o tema escolhido
  useEffect(() => {
    const bg = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim()
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', bg)
  }, [appearance.theme])

  const onSignedIn = useCallback(async () => {
    setSignedIn(true)
    if (vaultRef.current) {
      nav.reset({ name: 'home' })
      await sync()
    } else nav.reset({ name: 'repos' })
  }, [nav.reset, sync])

  const onVaultOpened = useCallback(
    (next: MobileVault) => {
      vaultRef.current = next
      setVault(next)
      setPostponed(new Set())
      setState(engine.state())
      nav.reset({ name: 'home' })
      void refreshTree()
    },
    [engine, nav.reset, refreshTree]
  )

  const signOut = useCallback(async () => {
    await engine.disconnect()
    clearPrefs()
    vaultRef.current = null
    setVault(null)
    setTree([])
    setSignedIn(false)
    setState(engine.state())
    nav.reset({ name: 'connect' })
  }, [engine, nav.reset])

  const showConflicts = useCallback(
    (path?: string) =>
      setPostponed((old) => {
        const next = new Set(old)
        for (const c of engine.state().conflicts) if (!path || c.path === path) next.delete(conflictKey(c))
        return next
      }),
    [engine]
  )

  const openPath = nav.route.name === 'file' || nav.route.name === 'board' ? nav.route.path : null
  const waiting = state.conflicts.filter((c) => !postponed.has(conflictKey(c)))
  // o do arquivo aberto primeiro
  const conflict: ConflictInfo | undefined = waiting.find((c) => c.path === openPath) ?? waiting[0]

  const resolve = async (c: ConflictInfo, choice: ConflictChoice): Promise<void> => {
    setResolving(true)
    try {
      await flushAll()
      const next = await engine.resolve({ path: c.path, choice, remoteSha: c.remoteSha })
      setState(next)
      await refreshTree()
      const again = next.conflicts.find((x) => x.path === c.path)
      if (again) {
        // se o GitHub mudou, o painel volta sozinho com a versão nova; se não mudou, algo falhou
        if (conflictKey(again) === conflictKey(c)) {
          toast(next.message ?? 'Não deu para resolver agora. Tente de novo.')
          setPostponed((old) => new Set(old).add(conflictKey(c)))
        }
      } else toast('Conflito resolvido')
    } catch (e) {
      toast(errMessage(e))
    } finally {
      setResolving(false)
    }
  }

  const value: AppContextValue = useMemo(
    () => ({
      engine,
      vault,
      tree,
      state,
      appearance,
      route: nav.route,
      go: nav.go,
      back: nav.back,
      reset: nav.reset,
      replace: nav.replace,
      toast,
      sync,
      refreshTree,
      showConflicts,
      onSignedIn,
      onVaultOpened,
      signOut
    }),
    [engine, vault, tree, state, appearance, nav, toast, sync, refreshTree, showConflicts, onSignedIn, onVaultOpened, signOut]
  )

  if (boot === 'loading') return <div className="hm-app hm-center hm-hand">Abrindo o Heft…</div>
  if (boot !== 'ready') {
    return (
      <div className="hm-app hm-center">
        <p role="alert">{boot.error}</p>
        <button type="button" className="hm-btn" onClick={() => location.reload()}>
          Tentar de novo
        </button>
      </div>
    )
  }

  const route: Route = !signedIn ? { name: 'connect' } : !vault && nav.route.name !== 'connect' ? { name: 'repos' } : nav.route

  return (
    <AppContext.Provider value={value}>
      <div className="hm-app">
        {route.name === 'connect' && <Connect canGoBack={signedIn} />}
        {route.name === 'repos' && <Repos />}
        {route.name === 'home' && <Home />}
        {route.name === 'settings' && <Settings />}
        {(route.name === 'file' || route.name === 'board') && (
          <FileScreen key={route.path} path={route.path} boardId={route.name === 'board' ? route.boardId : undefined} />
        )}
        {conflict && signedIn && vault && (
          <ConflictSheet
            key={conflictKey(conflict)}
            conflict={conflict}
            busy={resolving}
            onChoose={(choice) => void resolve(conflict, choice)}
            onClose={() => setPostponed((old) => new Set([...old, ...waiting.map(conflictKey)]))}
          />
        )}
        <div className="hm-toasts" aria-live="polite">
          {message && (
            <button type="button" key={message.id} className="hm-toast" onClick={() => setMessage(null)}>
              {message.text}
            </button>
          )}
        </div>
      </div>
    </AppContext.Provider>
  )
}
