import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { MenuAction } from '@shared/types'
import { titleFromPath } from '@shared/types'
import EditorHost from './components/EditorHost'
import GithubModal from './components/GithubModal'
import HomeScreen from './components/HomeScreen'
import LogDrawer from './components/LogDrawer'
import PublishModal from './components/PublishModal'
import SettingsModal from './components/SettingsModal'
import Sidebar from './components/Sidebar'
import TabBar from './components/TabBar'
import { UiProvider, useUi } from './components/ui/UiProvider'
import { useAppearance } from './lib/appearance'
import { flushAll, toggleActiveMode } from './lib/docStore'
import { errMessage } from './lib/errors'
import { allPathsLower, dirname, findNode, isInside, sketchList, visibleTree } from './lib/paths'
import { KEYS, loadJson, saveJson } from './lib/storage'
import { useExpanded } from './lib/useExpanded'
import { useFileOps } from './lib/useFileOps'
import { useGit } from './lib/useGit'
import { useProcessLog } from './lib/useProcessLog'
import { useTabs } from './lib/useTabs'
import { useVault } from './lib/useVault'

type Modal = null | 'github' | 'github-login' | 'publish'

function Shell(): React.JSX.Element | null {
  const ui = useUi()
  const platform = window.heft.platform
  const appearance = useAppearance()
  const { theme, font, toggle: toggleTheme } = appearance
  const log = useProcessLog()
  const vaultApi = useVault(ui)
  const { vault, rawTree } = vaultApi
  const root = vault?.root ?? null
  const tabs = useTabs(root)
  const exp = useExpanded(root)
  const git = useGit(root)

  const [selected, setSelected] = useState('')
  const [creatingFolder, setCreatingFolder] = useState<string | null>(null)
  const [dirty, setDirty] = useState<Set<string>>(() => new Set())
  const [modal, setModal] = useState<Modal>(null)
  const [logOpen, setLogOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const [sidebarWidth, setSidebarWidth] = useState(() => loadJson<number>(KEYS.sidebarWidth, 260))
  const [sidebarVisible, setSidebarVisible] = useState(() => loadJson<boolean>(KEYS.sidebarVisible, true))

  useEffect(() => saveJson(KEYS.sidebarWidth, sidebarWidth), [sidebarWidth])
  useEffect(() => saveJson(KEYS.sidebarVisible, sidebarVisible), [sidebarVisible])

  // atalho de Configurações (⌘, / Ctrl+,)
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === ',' && (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey) {
        e.preventDefault()
        setSettingsOpen((v) => !v)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // estado local de cada vault zera ao trocar
  useEffect(() => {
    setSelected('')
    setCreatingFolder(null)
    setDirty(new Set())
  }, [root])

  const nodes = useMemo(() => visibleTree(rawTree), [rawTree])
  const linkTargets = useMemo(
    () => [...new Set(sketchList(rawTree).map(titleFromPath))].sort((a, b) => a.localeCompare(b, 'pt-BR')),
    [rawTree]
  )

  // descarta abas de arquivos que não existem mais (uma vez por vault, após a 1ª leitura da árvore)
  const prunedFor = useRef<string | null>(null)
  useEffect(() => {
    if (!root || vaultApi.treeRoot !== root || !tabs.ready || prunedFor.current === root) return
    prunedFor.current = root
    const known = allPathsLower(rawTree)
    tabs.prune((p) => known.has(p.toLowerCase()))
  }, [root, vaultApi.treeRoot, tabs, rawTree])

  const selectedDir = useMemo(() => {
    const node = selected ? findNode(rawTree, selected) : null
    if (!node) return ''
    return node.kind === 'dir' ? node.path : dirname(node.path)
  }, [selected, rawTree])

  const ops = useFileOps({
    rawTree,
    reloadTree: vaultApi.reloadTree,
    tabs,
    reveal: exp.reveal,
    remapExpanded: exp.remap,
    setSelected,
    ui,
    vaultRoot: vault?.root ?? null
  })

  // ---- salvar / dirty ----
  const onDirtyChange = useCallback((path: string, isDirty: boolean) => {
    setDirty((prev) => {
      if (prev.has(path) === isDirty) return prev
      const next = new Set(prev)
      if (isDirty) next.add(path)
      else next.delete(path)
      return next
    })
  }, [])
  const gitSchedule = git.schedule
  const onSaved = useCallback(() => gitSchedule(4000), [gitSchedule])

  useEffect(() => {
    const flush = (): void => void flushAll()
    window.addEventListener('beforeunload', flush)
    return () => window.removeEventListener('beforeunload', flush)
  }, [])

  // ---- arquivos removidos fora do app: fecha a aba ----
  const tabsRef = useRef(tabs)
  tabsRef.current = tabs
  useEffect(
    () =>
      window.heft.onVaultChanged((e) => {
        if (e.kind !== 'unlink' && e.kind !== 'unlinkDir') return
        if (!tabsRef.current.tabs.some((t) => isInside(t, e.path))) return
        window.setTimeout(() => {
          for (const t of tabsRef.current.tabs) {
            if (!isInside(t, e.path)) continue
            window.heft.readFile(t).catch(() => tabsRef.current.close(t))
          }
        }, 350)
      }),
    []
  )

  // ---- sincronização ----
  const runSync = useCallback(async () => {
    if (!root || syncing) return
    const st = (await git.refresh()) ?? null
    if (!st || !st.isRepo || !st.hasRemote) {
      setModal('publish')
      return
    }
    setSyncing(true)
    log.clear()
    try {
      await flushAll()
      const r = await window.heft.sync()
      ui.toast(
        r.message || (r.ok ? 'Sincronizado.' : 'Falha na sincronização.'),
        r.ok ? 'success' : 'error',
        r.ok ? undefined : { action: { label: 'Ver log', onClick: () => setLogOpen(true) } }
      )
    } catch (e) {
      ui.toast(`Falha na sincronização: ${errMessage(e)}`, 'error', {
        action: { label: 'Ver log', onClick: () => setLogOpen(true) }
      })
    } finally {
      setSyncing(false)
      void git.refresh()
      void vaultApi.reloadTree()
    }
  }, [root, syncing, git, log, ui, vaultApi])

  // ---- ações do shell ----
  const newSketch = useCallback(() => void ops.createSketch(selectedDir), [ops, selectedDir])
  const newFolder = useCallback(() => {
    exp.reveal(selectedDir)
    setSidebarVisible(true)
    setCreatingFolder(selectedDir)
  }, [exp, selectedDir])

  const switchVault = useCallback(() => {
    setLogOpen(false)
    void vaultApi.close()
  }, [vaultApi])

  const onTabClose = tabs.close

  // menu nativo -> ações (ref evita reinscrever a cada render)
  const menuHandler = useRef<(a: MenuAction) => void>(() => undefined)
  menuHandler.current = (action) => {
    switch (action) {
      case 'open-vault':
        void vaultApi.openDialog()
        return
      case 'toggle-theme':
        toggleTheme()
        return
    }
    if (!vault) return
    switch (action) {
      case 'new-sketch':
        newSketch()
        break
      case 'new-folder':
        newFolder()
        break
      case 'close-tab':
        if (tabs.active) onTabClose(tabs.active)
        break
      case 'sync':
        void runSync()
        break
      case 'toggle-sidebar':
        setSidebarVisible((v) => !v)
        break
      case 'toggle-mode':
        toggleActiveMode()
        break
      case 'next-tab':
        tabs.step(1)
        break
      case 'prev-tab':
        tabs.step(-1)
        break
    }
  }
  useEffect(() => window.heft.onMenu((a) => menuHandler.current(a)), [])

  const treeActions = useMemo(
    () => ({
      newSketch: (dir: string) => void ops.createSketch(dir),
      newFolder: (dir: string) => {
        exp.reveal(dir)
        setCreatingFolder(dir)
      },
      reveal: (p: string) => void ops.reveal(p),
      trash: (p: string) => void ops.trashNode(p)
    }),
    [ops, exp]
  )

  if (vaultApi.booting) return <div className="boot" />

  const closeModal = (): void => setModal(null)

  const settingsModal = settingsOpen ? (
    <SettingsModal appearance={appearance} onClose={() => setSettingsOpen(false)} />
  ) : null

  const githubModal =
    modal === 'github' || modal === 'github-login' ? (
      <GithubModal
        log={log}
        loginOnly={modal === 'github-login'}
        onClose={closeModal}
        onVault={vaultApi.adopt}
        onLoggedIn={() => setModal('publish')}
      />
    ) : null

  if (!vault) {
    return (
      <>
        <HomeScreen
          recents={vaultApi.recents}
          platform={platform}
          onOpenFolder={() => void vaultApi.openDialog()}
          onCreate={() => void vaultApi.createDialog()}
          onGithub={() => setModal('github')}
          onOpenRecent={(r) => void vaultApi.open(r)}
          onRemoveRecent={vaultApi.removeRecent}
          onSettings={() => setSettingsOpen(true)}
        />
        {githubModal}
        {settingsModal}
      </>
    )
  }

  return (
    <div className="app">
      <TabBar
        tabs={tabs.tabs}
        active={tabs.active}
        dirty={dirty}
        platform={platform}
        theme={theme}
        onSelect={(p) => {
          tabs.open(p)
          setSelected(p)
        }}
        onClose={onTabClose}
        onMove={tabs.move}
        onNew={newSketch}
        onToggleSidebar={() => setSidebarVisible((v) => !v)}
        onToggleTheme={toggleTheme}
        onOpenSettings={() => setSettingsOpen(true)}
      />
      <div className="body">
        {sidebarVisible && (
          <Sidebar
            vault={vault}
            width={sidebarWidth}
            nodes={nodes}
            expanded={exp.expanded}
            selected={selected}
            activePath={tabs.active}
            dirty={dirty}
            platform={platform}
            creatingFolder={creatingFolder}
            gitStatus={git.status}
            syncing={syncing}
            logOpen={logOpen}
            onResize={setSidebarWidth}
            onToggle={exp.toggle}
            onSelect={setSelected}
            onOpen={tabs.open}
            onCreateFolder={(parent, name) => {
              setCreatingFolder(null)
              void ops.createFolder(parent, name)
            }}
            onCancelCreateFolder={() => setCreatingFolder(null)}
            onRename={(p, n) => void ops.renameNode(p, n)}
            onMove={(from, to) => void ops.moveNode(from, to)}
            actions={treeActions}
            onNewSketch={newSketch}
            onNewFolder={newFolder}
            onSync={() => void runSync()}
            onSwitchVault={switchVault}
            onToggleLog={() => setLogOpen((v) => !v)}
          />
        )}
        <main className="main">
          {tabs.active ? (
            <EditorHost
              key={`${vault.root}::${tabs.active}`}
              path={tabs.active}
              vaultRoot={vault.root}
              theme={theme}
              defaultFont={font}
              linkTargets={linkTargets}
              onOpenLink={(t) => void ops.openLink(t)}
              onDirtyChange={onDirtyChange}
              onSaved={onSaved}
              onClose={onTabClose}
            />
          ) : (
            <div className="empty-main">
              <p>Nenhum sketch aberto.</p>
              <button className="btn primary" onClick={newSketch}>
                Novo sketch
              </button>
            </div>
          )}
          {logOpen && <LogDrawer log={log} onClose={() => setLogOpen(false)} />}
        </main>
      </div>
      {githubModal}
      {settingsModal}
      {modal === 'publish' && (
        <PublishModal
          vault={vault}
          log={log}
          onClose={closeModal}
          onNeedConnect={() => setModal('github-login')}
          onPublished={() => void git.refresh()}
        />
      )}
    </div>
  )
}

export default function App(): React.JSX.Element {
  return (
    <UiProvider>
      <Shell />
    </UiProvider>
  )
}
