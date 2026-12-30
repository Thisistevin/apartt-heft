import { useEffect, useRef, useState } from 'react'
import { completionKeymap } from '@codemirror/autocomplete'
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands'
import { markdown, markdownLanguage } from '@codemirror/lang-markdown'
import { languages } from '@codemirror/language-data'
import { search, searchKeymap } from '@codemirror/search'
import { Compartment, EditorState, Prec } from '@codemirror/state'
import { EditorView, drawSelection, dropCursor, keymap, placeholder } from '@codemirror/view'
import type { EditorProps } from '../types'
import { formatKeymap } from './commands'
import { livePreview } from './livePreview'
import { richStyle } from './richStyle'
import { richToolbar } from './richToolbar'
import { fontExtension, themeExtension } from './theme'
import { wikilinks } from './wikilinks'
import './markdown.css'

const SAVE_DEBOUNCE_MS = 300

function countWords(text: string): number {
  // tags de cor/fonte e comentários de cor de bloco não são palavras
  text = text.replace(/<\/?span\b[^<>]*>|<!--\s*color:[a-z]+\s*-->/g, '')
  return text.match(/[\p{L}\p{N}][\p{L}\p{N}'’_-]*/gu)?.length ?? 0
}

/** Extras opcionais para quem embute o editor fora do app de desktop (PWA). */
type Props = EditorProps & {
  /** entrega a view (para uma barra de formatação própria); `null` ao desmontar */
  onView?: (view: EditorView | null) => void
  /** barra flutuante de cor/fonte sobre a seleção (padrão: ligada) */
  floatingToolbar?: boolean
}

export default function MarkdownEditor({
  doc,
  theme,
  font,
  onChange,
  linkTargets,
  onOpenLink,
  onView,
  floatingToolbar = true
}: Props): React.JSX.Element {
  const hostRef = useRef<HTMLDivElement>(null)
  const viewRef = useRef<EditorView | null>(null)
  const themeCompartment = useRef(new Compartment())
  const fontCompartment = useRef(new Compartment())
  const latest = useRef({ onChange, onOpenLink, linkTargets, theme, font })
  const [words, setWords] = useState(() => countWords(doc.markdown))

  // Callbacks e alvos ficam em ref: o editor é criado uma vez só.
  useEffect(() => {
    latest.current = { onChange, onOpenLink, linkTargets, theme, font }
  })

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    let pending = false
    let timer: ReturnType<typeof setTimeout> | undefined

    const flush = (updateWords: boolean): void => {
      clearTimeout(timer)
      timer = undefined
      if (!pending) return
      pending = false
      const text = view.state.doc.toString()
      latest.current.onChange({ markdown: text })
      if (updateWords) setWords(countWords(text))
    }

    const view = new EditorView({
      parent: host,
      state: EditorState.create({
        doc: doc.markdown,
        extensions: [
          history(),
          drawSelection(),
          dropCursor(),
          EditorView.lineWrapping,
          // inclui o markdownKeymap (Enter continua listas, Backspace remove marcador)
          markdown({ base: markdownLanguage, codeLanguages: languages }),
          placeholder('Comece a escrever… use [[ ]] para citar outro sketch'),
          livePreview(),
          richStyle(),
          floatingToolbar ? richToolbar() : [],
          wikilinks({
            getTargets: () => latest.current.linkTargets,
            onOpen: (target) => latest.current.onOpenLink(target)
          }),
          Prec.high(keymap.of(formatKeymap)),
          keymap.of([...completionKeymap, ...searchKeymap, ...historyKeymap, ...defaultKeymap]),
          search({ top: true }),
          themeCompartment.current.of(themeExtension(latest.current.theme)),
          fontCompartment.current.of(fontExtension(latest.current.font)),
          EditorView.updateListener.of((u) => {
            if (!u.docChanged) return
            pending = true
            clearTimeout(timer)
            timer = setTimeout(() => flush(true), SAVE_DEBOUNCE_MS)
          })
        ]
      })
    })
    viewRef.current = view
    onView?.(view)

    return () => {
      flush(false)
      onView?.(null)
      view.destroy()
      viewRef.current = null
    }
    // doc.markdown só é lido no mount: trocar de aba remonta o componente
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    viewRef.current?.dispatch({ effects: themeCompartment.current.reconfigure(themeExtension(theme)) })
  }, [theme])

  useEffect(() => {
    viewRef.current?.dispatch({ effects: fontCompartment.current.reconfigure(fontExtension(font)) })
  }, [font])

  return (
    <div className="md-editor">
      <div className="md-editor-host" ref={hostRef} />
      <div className="md-footer">{words === 1 ? '1 palavra' : `${words} palavras`}</div>
    </div>
  )
}
