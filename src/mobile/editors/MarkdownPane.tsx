import { useEffect, useRef, useState } from 'react'
import { startCompletion } from '@codemirror/autocomplete'
import { EditorSelection } from '@codemirror/state'
import type { EditorView } from '@codemirror/view'
import MarkdownEditor from '@renderer/editors/markdown/MarkdownEditor'
import { toggleWrap } from '@renderer/editors/markdown/commands'
import { blockAt, selectionAttrs, setBlockColor, setSpanAttr } from '@renderer/editors/markdown/richText'
import { PALETTE, type ColorKey, type FontKey } from '@shared/palette'
import type { HeftDocument } from '@shared/types'
import type { Theme } from '@renderer/editors/types'
import type { FileSession } from '../lib/session'
import type { DocPatch } from '../lib/doc'
import { toggleLinePrefix, type LineKind } from '../lib/mdLine'
import { IconLink, IconList, IconTask } from '../ui/Icons'

interface Props {
  session: FileSession
  doc: HeftDocument
  theme: Theme
  font: FontKey
  linkTargets: string[]
  onOpenLink: (target: string) => void
  apply: (patch: DocPatch) => void
}

function prefixLines(view: EditorView, kind: LineKind): void {
  const { state } = view
  const lines = new Set<number>()
  for (const r of state.selection.ranges) {
    for (let n = state.doc.lineAt(r.from).number; n <= state.doc.lineAt(r.to).number; n++) lines.add(n)
  }
  const changes = state.changes(
    [...lines].map((n) => {
      const line = state.doc.line(n)
      const c = toggleLinePrefix(line.text, kind)
      return { from: line.from + c.from, to: line.from + c.to, insert: c.insert }
    })
  )
  // o cursor no começo da linha fica depois do marcador
  view.dispatch({ changes, selection: state.selection.map(changes, 1), userEvent: 'input.format' })
}

function insertLink(view: EditorView): void {
  const change = view.state.changeByRange((r) => ({
    changes: [
      { from: r.from, insert: '[[' },
      { from: r.to, insert: ']]' }
    ],
    range: EditorSelection.range(r.from + 2, r.to + 2)
  }))
  view.dispatch(change, { userEvent: 'input' })
  startCompletion(view)
}

/** Seleção colore o trecho; só o cursor colore o bloco (título ou parágrafo). */
function paint(view: EditorView, color: ColorKey | null): void {
  const { state } = view
  const range = state.selection.main
  if (range.empty) {
    if (!blockAt(state, range.head)) return
    const change = setBlockColor(state, range.head, color)
    if (change) view.dispatch({ changes: change, userEvent: 'input.format' })
  } else {
    const same = color !== null && selectionAttrs(state).color === color
    const changes = setSpanAttr(state, 'color', same ? null : color)
    if (changes.length) view.dispatch({ changes, userEvent: 'input.format' })
  }
}

export default function MarkdownPane({ session, doc, theme, font, linkTargets, onOpenLink, apply }: Props): React.JSX.Element {
  const viewRef = useRef<EditorView | null>(null)
  /** último texto conhecido do editor: só o que mudar depois disso é gravado */
  const seen = useRef('')
  const [colors, setColors] = useState(false)
  // o editor é criado uma vez; alterações de uma versão já substituída são ignoradas
  const revision = useRef(session.revision)
  const applyRef = useRef(apply)
  applyRef.current = apply

  const emit = useRef((markdown: string): void => {
    if (session.revision !== revision.current) return
    seen.current = markdown
    applyRef.current({ markdown })
  }).current

  const onView = useRef((view: EditorView | null): void => {
    viewRef.current = view
    if (!view) return
    seen.current = view.state.doc.toString()
    // cursor no fim: ao abrir, nenhuma linha aparece com a sintaxe revelada
    view.dispatch({ selection: { anchor: view.state.doc.length } })
  }).current

  useEffect(() => {
    // o editor agrupa as teclas: antes de gravar ou comparar, busca o que só está na tela
    session.collect = () => {
      const text = viewRef.current?.state.doc.toString()
      if (text !== undefined && text !== seen.current) emit(text)
    }
    return () => {
      session.collect = null
    }
  }, [session, emit])

  const run = (action: (view: EditorView) => void): void => {
    const view = viewRef.current
    if (!view) return
    action(view)
    view.focus()
  }

  const button = (label: string, content: React.ReactNode, action: () => void): React.JSX.Element => (
    <button type="button" aria-label={label} onClick={action}>
      {content}
    </button>
  )

  return (
    <div className="hm-md">
      <MarkdownEditor
        doc={doc}
        theme={theme}
        font={font}
        linkTargets={linkTargets}
        onOpenLink={onOpenLink}
        onChange={(patch) => {
          if (patch.markdown !== undefined) emit(patch.markdown)
        }}
        onView={onView}
        floatingToolbar={false}
      />
      {/* tocar na barra não pode tirar o foco do texto nem fechar o teclado */}
      <div className="hm-toolbar" onMouseDown={(e) => e.preventDefault()}>
        {colors && (
          <div className="hm-toolbar-row" role="group" aria-label="Cor">
            <button type="button" className="hm-color none" aria-label="Sem cor" onClick={() => run((v) => paint(v, null))} />
            {PALETTE.map((c) => (
              <button
                key={c.key}
                type="button"
                className="hm-color"
                aria-label={c.name}
                onClick={() => run((v) => paint(v, c.key))}
              >
                <span style={{ background: c.base }} />
              </button>
            ))}
          </div>
        )}
        <div className="hm-toolbar-row" role="toolbar" aria-label="Formatação">
          {button('Título', 'H', () => run((v) => prefixLines(v, 'heading')))}
          {button('Lista', <IconList />, () => run((v) => prefixLines(v, 'list')))}
          {button('Tarefa', <IconTask />, () => run((v) => prefixLines(v, 'task')))}
          {button('Negrito', <b>B</b>, () => run((v) => void toggleWrap('**')(v)))}
          {button('Itálico', <i>I</i>, () => run((v) => void toggleWrap('*')(v)))}
          <button type="button" aria-label="Cor" aria-expanded={colors} onClick={() => setColors(!colors)}>
            <span className="hm-color-wheel" aria-hidden="true" />
          </button>
          {button('Link para outro arquivo', <IconLink />, () => run(insertLink))}
        </div>
      </div>
    </div>
  )
}
