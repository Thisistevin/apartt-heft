import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react'
import type { HeftDocument } from '@shared/types'
import type { EditorProps } from '../types'
import { BoardStore } from './boardStore'
import './visual.css'

// O Excalidraw é pesado: só entra no bundle da vista Canvas, sob demanda.
const CanvasView = lazy(() => import('./CanvasView'))

/**
 * Editor visual: sempre o canvas do Excalidraw. Boards kanban vivem DENTRO do canvas, como
 * elementos `embeddable` (`heft-board://<id>`); os dados deles ficam em `doc.boards`.
 */
export default function VisualEditor(props: EditorProps): React.JSX.Element {
  const { doc, theme, font, linkTargets, onOpenLink } = props
  const onChangeRef = useRef(props.onChange)
  onChangeRef.current = props.onChange

  const [store] = useState(() => new BoardStore(doc.boards ?? {}))
  // `boards` que nós mesmos enviamos ao shell: o eco volta igual e é ignorado.
  const lastSent = useRef(doc.boards)

  const onChange = useCallback((patch: Partial<HeftDocument>) => {
    if (patch.boards) lastSent.current = patch.boards
    onChangeRef.current(patch)
  }, [])

  // Mudança externa (ex.: arquivo recarregado do disco) -> adota.
  useEffect(() => {
    if (doc.boards && doc.boards !== lastSent.current) {
      lastSent.current = doc.boards
      store.replaceAll(doc.boards)
    }
  }, [doc.boards, store])

  return (
    <div className="heft-visual">
      <Suspense fallback={<div className="hv-loading">Carregando canvas…</div>}>
        <CanvasView
          canvas={doc.canvas}
          store={store}
          theme={theme}
          font={font}
          linkTargets={linkTargets}
          onChange={onChange}
          onOpenLink={onOpenLink}
        />
      </Suspense>
    </div>
  )
}
