import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react'
import { errMessage } from '@renderer/lib/errors'
import { getMdFont, setMdFont } from '@renderer/lib/mdFonts'
import { dirname, sanitizeName, sketchList } from '@renderer/lib/paths'
import { fileExt, isMarkdownFile, titleFromPath, type HeftDocument } from '@shared/types'
import { FileSession, settle, type SessionEvent } from '../lib/session'
import { availableModes, boardIds, initialMode, patchDoc, readDoc, type DocPatch, type ViewMode } from '../lib/doc'
import { createFile, takenPaths } from '../lib/files'
import { addRecent, getMode, remapPrefs, setMode } from '../lib/prefs'
import { useApp } from '../lib/context'
import Sheet from '../ui/Sheet'
import Segmented from '../ui/Segmented'
import { IconBack, IconMore } from '../ui/Icons'
import BoardPane from '../editors/BoardPane'
import FileMenu from './FileMenu'

// os editores pesados só entram quando usados
const MarkdownPane = lazy(() => import('../editors/MarkdownPane'))
const CanvasPane = lazy(() => import('../editors/CanvasPane'))

const MODE_NAMES: Record<ViewMode, string> = { canvas: 'Canvas', text: 'Texto', board: 'Board' }

export default function FileScreen({ path, boardId }: { path: string; boardId?: string }): React.JSX.Element {
  const app = useApp()
  const { engine, vault, state, appearance, go, back, reset, replace } = app
  const appRef = useRef(app)
  appRef.current = app

  const [session, setSession] = useState<FileSession | null>(null)
  const [failure, setFailure] = useState('')
  const [reload, setReload] = useState(0)
  const [, setTick] = useState(0)
  const [mode, setModeState] = useState<ViewMode | null>(null)
  const [picked, setPicked] = useState('')
  const [menu, setMenu] = useState(false)
  const [missing, setMissing] = useState<string | null>(null)
  const parsed = useRef<{ text: string; read: ReturnType<typeof readDoc> } | null>(null)

  useEffect(() => {
    let alive = true
    let current: FileSession | null = null
    const onEvent = (event: SessionEvent): void => {
      const { toast, refreshTree, reset: home } = appRef.current
      if (event.type === 'reload') setTick((n) => n + 1)
      else if (event.type === 'error') toast(event.message)
      else if (event.type === 'kept') {
        toast(`Chegou outra versão do GitHub. Ela está em “${titleFromPath(event.copy)}”.`)
        void refreshTree()
      } else {
        toast(
          event.copy
            ? `Apagado no GitHub. Sua edição está em “${titleFromPath(event.copy)}”.`
            : 'Este arquivo foi apagado no GitHub.'
        )
        void refreshTree()
        // a gravação pode terminar depois de o usuário já ter ido para outra tela
        if (alive) home({ name: 'home' })
      }
    }
    settle(path)
      .then(async (left) => ({ left, raw: left ? left.base : await engine.readFile(path) }))
      .then(({ left, raw }) => {
        current = new FileSession(
          {
            readFile: (p) => engine.readFile(p),
            writeFile: (p, text, seen) => engine.writeFile(p, text, seen),
            takenPaths: () => takenPaths(engine),
            deviceName: () => engine.device().name
          },
          path,
          raw,
          onEvent
        )
        if (left) current.update(left.text)
        // saiu antes de abrir: só interessa o rascunho recuperado
        if (!alive) return void current.dispose()
        setSession(current)
        setFailure('')
        const { vault: open, sync } = appRef.current
        if (open) addRecent(open.nwo, path)
        // abre do cache na hora e confere o GitHub em paralelo
        void current.externalChange()
        void sync()
      })
      .catch((e: unknown) => {
        if (alive) setFailure(errMessage(e))
      })
    const off = engine.onFilesChanged((paths) => {
      if (paths.includes(path)) void current?.externalChange()
    })
    return () => {
      alive = false
      off()
      void current?.dispose()
    }
  }, [engine, path, reload])

  /** documento do texto atual (o mesmo objeto enquanto o texto não mudar) */
  const read = useCallback((): ReturnType<typeof readDoc> | null => {
    if (!session) return null
    if (parsed.current?.text !== session.text) parsed.current = { text: session.text, read: readDoc(path, session.text) }
    return parsed.current.read
  }, [session, path])

  const getDoc = useCallback((): HeftDocument | null => read()?.doc ?? null, [read])

  const apply = useCallback(
    (patch: DocPatch) => {
      if (!session || !read()?.doc) return
      session.update(patchDoc(path, session.text, patch))
      setTick((n) => n + 1)
    },
    [session, path, read]
  )

  const result = read()
  const doc = result?.doc
  const modes = doc ? availableModes(path, doc) : []
  if (doc && vault && (!mode || !modes.includes(mode))) setModeState(initialMode(path, doc, getMode(vault.nwo, path)))

  const md = isMarkdownFile(path)
  const ownFont = md ? getMdFont(vault?.nwo ?? '', path) : doc?.font
  const font = ownFont ?? appearance.font
  const inConflict = state.conflicts.some((c) => c.path === path)
  const linkTargets = sketchList(app.tree).map(titleFromPath)

  // mesma regra do desktop: primeiro o caminho sem extensão, depois o título (a mesma pasta antes)
  const openLink = useCallback(
    (target: string) => {
      const raw = target.trim().replace(/\.heft\.json$/i, '').replace(/\.(md|markdown)$/i, '')
      if (!raw) return
      const wanted = raw.toLowerCase()
      const files = sketchList(appRef.current.tree)
      const titled = files.filter((p) => titleFromPath(p).toLowerCase() === wanted)
      const hit =
        files.find((p) => p.slice(0, -fileExt(p).length).toLowerCase() === wanted) ??
        titled.find((p) => dirname(p) === dirname(path)) ??
        titled[0]
      if (hit) go({ name: 'file', path: hit })
      else setMissing(raw)
    },
    [go, path]
  )

  /** Como no desktop, o link que não existe é criado na raiz, ou no caminho que ele indica. */
  const createMissing = (link: string): void => {
    if (!vault) return
    const parts = link.split('/').map(sanitizeName).filter(Boolean)
    const name = parts.pop() ?? ''
    createFile(engine, vault.nwo, 'note', parts.join('/'), name)
      .then(async (created) => {
        await app.refreshTree()
        setMissing(null)
        go({ name: 'file', path: created })
      })
      .catch((e: unknown) => app.toast(errMessage(e)))
  }

  const openBoard = useCallback((id: string) => go({ name: 'board', path, boardId: id }), [go, path])

  const rename = async (to: string): Promise<void> => {
    if (to === path || !vault || !session) return setMenu(false)
    try {
      const taken = await takenPaths(engine)
      if (to.toLowerCase() !== path.toLowerCase() && taken.has(to.toLowerCase())) {
        return app.toast('Já existe um arquivo com esse nome nessa pasta.')
      }
      await session.flush()
      // a gravação falhou (o aviso já apareceu): renomear agora levaria a versão antiga
      if (session.dirty) return
      session.close()
      await engine.rename(path, to)
      remapPrefs(vault.nwo, path, to)
      await app.refreshTree()
      replace({ name: 'file', path: to })
    } catch (e) {
      app.toast(errMessage(e))
      setReload((n) => n + 1)
    }
  }

  const remove = async (): Promise<void> => {
    if (!vault || !session) return
    try {
      await session.flush()
      session.close()
      await engine.remove(path)
      remapPrefs(vault.nwo, path)
      await app.refreshTree()
      app.toast('Arquivo excluído')
      reset({ name: 'home' })
    } catch (e) {
      app.toast(errMessage(e))
      setReload((n) => n + 1)
    }
  }

  const setFont = (next: Parameters<React.ComponentProps<typeof FileMenu>['onFont']>[0]): void => {
    if (md) {
      setMdFont(vault?.nwo ?? '', path, next ?? undefined)
      setTick((n) => n + 1)
    } else apply({ font: next })
  }

  const loading = <div className="hm-center hm-hand">Abrindo…</div>

  const board = (selected: string | undefined, onSelect: (id: string) => void): React.JSX.Element => (
    <BoardPane
      session={session!}
      doc={doc!}
      getDoc={getDoc}
      apply={apply}
      selected={selected}
      onSelect={onSelect}
      theme={appearance.theme}
      font={font}
      onOpenLink={openLink}
    />
  )

  return (
    <>
      <header className="hm-top">
        <button type="button" className="hm-icon" onClick={back} aria-label="Voltar">
          <IconBack />
        </button>
        <h1>{titleFromPath(path)}</h1>
        {!boardId && doc && (
          <button type="button" className="hm-icon" onClick={() => setMenu(true)} aria-label="Ações do arquivo">
            <IconMore />
          </button>
        )}
      </header>
      {!boardId && mode && modes.length > 1 && (
        <Segmented
          label="Modo de visualização"
          value={mode}
          options={modes.map((m) => ({ value: m, label: MODE_NAMES[m] }))}
          onChange={(next) => {
            session?.collect()
            setModeState(next)
            if (vault) setMode(vault.nwo, path, next)
          }}
        />
      )}
      {inConflict && (
        <button type="button" className="hm-banner" onClick={() => app.showConflicts(path)}>
          Este arquivo tem duas versões. Toque para escolher.
        </button>
      )}
      <main className="hm-pane">
        {failure ? (
          <div className="hm-center">
            <p role="alert">{failure}</p>
          </div>
        ) : result?.error ? (
          <div className="hm-center">
            <p role="alert">{result.error}</p>
          </div>
        ) : !doc || !session ? (
          loading
        ) : boardId ? (
          board(boardId, (id) => replace({ name: 'board', path, boardId: id }))
        ) : null}
        {doc && session && mode && (
          // o canvas continua montado por baixo do board em tela cheia (zoom e posição ficam)
          <div className="hm-pane-body" hidden={!!boardId}>
            <Suspense fallback={loading}>
              {mode === 'text' && !boardId && (
                <MarkdownPane
                  key={session.revision}
                  session={session}
                  doc={doc}
                  theme={appearance.theme}
                  font={font}
                  linkTargets={linkTargets}
                  onOpenLink={openLink}
                  apply={apply}
                />
              )}
              {mode === 'canvas' && (
                <CanvasPane
                  session={session}
                  doc={doc}
                  getDoc={getDoc}
                  apply={apply}
                  theme={appearance.theme}
                  font={font}
                  onOpenBoard={openBoard}
                  onOpenLink={openLink}
                />
              )}
              {mode === 'board' && !boardId && board(picked || boardIds(doc)[0], setPicked)}
            </Suspense>
          </div>
        )}
      </main>
      {menu && (
        <FileMenu
          path={path}
          font={ownFont}
          inConflict={inConflict}
          onFont={setFont}
          onRename={rename}
          onDelete={remove}
          onClose={() => setMenu(false)}
        />
      )}
      {missing && (
        <Sheet title="Arquivo não encontrado" onClose={() => setMissing(null)}>
          <p>Criar a nota “{missing}”?</p>
          <div className="hm-stack">
            <button type="button" className="hm-btn primary" onClick={() => createMissing(missing)}>
              Criar nota
            </button>
            <button type="button" className="hm-btn" onClick={() => setMissing(null)}>
              Cancelar
            </button>
          </div>
        </Sheet>
      )}
    </>
  )
}
