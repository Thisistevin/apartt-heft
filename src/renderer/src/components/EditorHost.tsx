import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import type { FontKey } from '@shared/palette'
import { isMarkdownFile, titleFromPath, type EditorMode, type HeftDocument } from '@shared/types'
import type { EditorProps, Theme } from '../editors/types'
import { fingerprint, isSeen, isSelfWrite, markSeen, readRaw, registerHost, saveDoc, toDoc } from '../lib/docStore'
import { errMessage } from '../lib/errors'
import { getMdFont, setMdFont } from '../lib/mdFonts'
import { dirname } from '../lib/paths'
import ErrorBoundary from './ErrorBoundary'
import FontMenu from './FontMenu'
import Segmented from './Segmented'
import { useUi } from './ui/UiProvider'

const VisualEditor = lazy(() => import('../editors/visual/VisualEditor'))
const MarkdownEditor = lazy(() => import('../editors/markdown/MarkdownEditor'))

const SAVE_DEBOUNCE_MS = 500

interface Props {
  path: string
  /** raiz do vault: chave da fonte por arquivo dos .md puros */
  vaultRoot: string
  theme: Theme
  /** fonte padrão do app (usada quando o arquivo não tem `font`) */
  defaultFont: FontKey
  linkTargets: string[]
  onOpenLink: (target: string) => void
  onDirtyChange: (path: string, dirty: boolean) => void
  onSaved: (path: string) => void
  onClose: (path: string) => void
}

/**
 * Carrega o arquivo, hospeda o editor certo e salva com debounce.
 * O pai usa `key` = vault + caminho, então trocar de aba remonta (e faz flush).
 */
export default function EditorHost(props: Props): React.JSX.Element {
  const { path, vaultRoot, theme, defaultFont, linkTargets, onOpenLink } = props
  // .md puro não guarda a fonte no arquivo: vem das preferências do app
  const [mdFont, setMdFontState] = useState<FontKey | undefined>(() => getMdFont(vaultRoot, path))
  const ui = useUi()
  const [doc, setDoc] = useState<HeftDocument | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [rev, setRev] = useState(0)

  const docRef = useRef<HeftDocument | null>(null)
  const baseline = useRef('')
  const dirty = useRef(false)
  const timer = useRef<number | undefined>(undefined)
  const cancelled = useRef(false)
  const cb = useRef({ ui, ...props })
  cb.current = { ui, ...props }

  const flush = useCallback(async (): Promise<void> => {
    window.clearTimeout(timer.current)
    const d = docRef.current
    if (!dirty.current || !d || cancelled.current) return
    dirty.current = false
    const fp = fingerprint(d)
    try {
      if (fp !== baseline.current) {
        const copy = await saveDoc(path, d)
        baseline.current = fp
        cb.current.onSaved(path)
        if (copy) {
          cb.current.ui.toast(
            `"${titleFromPath(path)}" mudou fora do editor enquanto você editava. A outra versão ficou em "${titleFromPath(copy)}".`,
            'info',
            { ms: 10_000 }
          )
        }
      }
    } catch (e) {
      dirty.current = true
      cb.current.ui.toast(`Não foi possível salvar "${titleFromPath(path)}": ${errMessage(e)}`, 'error')
    }
    if (!dirty.current) cb.current.onDirtyChange(path, false)
  }, [path])

  const applyPatch = useCallback(
    (patch: Partial<HeftDocument>): void => {
      const cur = docRef.current
      if (!cur || cancelled.current) return
      const next = { ...cur, ...patch }
      docRef.current = next
      setDoc(next)
      dirty.current = true
      cb.current.onDirtyChange(path, true)
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => void flush(), SAVE_DEBOUNCE_MS)
    },
    [path, flush]
  )

  const load = useCallback(
    async (isReload: boolean): Promise<void> => {
      try {
        const raw = await readRaw(path)
        // edição local em andamento não é descartada: ao gravar, a versão do disco vai para uma cópia
        if (cancelled.current || (isReload && (dirty.current || isSeen(path, raw)))) return
        const d = toDoc(path, raw)
        const fp = fingerprint(d)
        if (isReload && fp !== baseline.current) {
          // Desmonta o editor antes de trocar o documento: ele entrega o que ainda não tinha subido.
          flushSync(() => setDoc(null))
          if (dirty.current) {
            setDoc(docRef.current)
            return
          }
        }
        markSeen(path, raw)
        if (isReload && fp === baseline.current) return
        docRef.current = d
        baseline.current = fp
        setDoc(d)
        setError(null)
        if (isReload) setRev((r) => r + 1)
      } catch (e) {
        if (!cancelled.current && !isReload) setError(errMessage(e))
      }
    },
    [path]
  )

  // carga inicial
  useEffect(() => {
    cancelled.current = false
    void load(false)
    return () => {
      // desmontar (trocar/fechar aba): grava o que estiver pendente
      void flush()
    }
  }, [load, flush])

  // registro p/ flushAll, cancelamento (exclusão) e atalho de modo
  useEffect(() => {
    return registerHost({
      path,
      flush,
      cancel: () => {
        cancelled.current = true
        dirty.current = false
        window.clearTimeout(timer.current)
        cb.current.onDirtyChange(path, false)
      },
      toggleMode: () => {
        const cur = docRef.current
        if (cur && !isMarkdownFile(path)) applyPatch({ mode: cur.mode === 'visual' ? 'markdown' : 'visual' })
      }
    })
  }, [path, flush, applyPatch])

  // arquivo mudou no disco (ex.: baixado do GitHub): recarrega quando não houver edição pendente
  useEffect(() => {
    let t: number | undefined
    const check = (): void => {
      // Logo após uma gravação nossa o evento pode ser eco ou uma troca de verdade: confere depois.
      if (dirty.current || isSelfWrite(path)) t = window.setTimeout(check, 500)
      else void load(true)
    }
    const off = window.heft.onVaultChanged((e) => {
      if (e.path !== path || (e.kind !== 'change' && e.kind !== 'add')) return
      window.clearTimeout(t)
      t = window.setTimeout(check, 150)
    })
    return () => {
      off()
      window.clearTimeout(t)
    }
  }, [path, load])

  if (error) {
    return (
      <div className="editor-error">
        <h3>Não foi possível abrir "{titleFromPath(path)}"</h3>
        <p>{error}</p>
        <div className="row">
          <button className="btn" onClick={() => void load(false)}>
            Tentar de novo
          </button>
          <button className="btn" onClick={() => props.onClose(path)}>
            Fechar aba
          </button>
        </div>
      </div>
    )
  }
  if (!doc) return <div className="editor-loading">Abrindo…</div>

  const folder = dirname(path)
  // .md puro: só o editor Markdown, sem canvas; a fonte fica nas preferências do app
  const plainMd = isMarkdownFile(path)
  const editorProps: EditorProps = {
    doc,
    theme,
    font: (plainMd ? mdFont : doc.font) ?? defaultFont,
    onChange: applyPatch,
    linkTargets,
    onOpenLink
  }
  const Editor = plainMd || doc.mode === 'markdown' ? MarkdownEditor : VisualEditor

  return (
    <div className="editor-host">
      <header className="editor-head">
        <h1 className="editor-title" title={path}>
          {folder && <span className="editor-folder">{folder}/</span>}
          {titleFromPath(path)}
        </h1>
        <span className="spacer" />
        <FontMenu
          value={plainMd ? mdFont : doc.font}
          appFont={defaultFont}
          // undefined = padrão do app; no .heft.json, JSON.stringify omite a chave ao salvar
          onChange={(font) => {
            if (plainMd) {
              setMdFont(vaultRoot, path, font)
              setMdFontState(font)
            } else applyPatch({ font })
          }}
        />
        {plainMd ? (
          <span className="editor-badge" title="Arquivo Markdown puro: abre só no modo Markdown">.md</span>
        ) : (
          <Segmented<EditorMode>
            label="Modo"
            value={doc.mode}
            options={[
              { value: 'visual', label: 'Visual' },
              { value: 'markdown', label: 'Markdown' }
            ]}
            onChange={(mode) => applyPatch({ mode })}
          />
        )}
      </header>
      <div className="editor-body">
        <div className="editor-fill">
          <ErrorBoundary key={`${path}:${doc.mode}:${rev}`}>
            <Suspense fallback={<div className="editor-loading">Carregando editor…</div>}>
              <Editor key={`${path}:${doc.mode}:${rev}`} {...editorProps} />
            </Suspense>
          </ErrorBoundary>
        </div>
      </div>
    </div>
  )
}
