import { Suspense, lazy, useCallback, useRef } from 'react'
import type { BoardData, CanvasData } from '@shared/types'
import type { EditorProps } from '../types'
import Board from './Board'
import './visual.css'

// O Excalidraw é pesado: só entra no bundle da vista Canvas, sob demanda.
const CanvasView = lazy(() => import('./CanvasView'))

export default function VisualEditor(props: EditorProps): React.JSX.Element {
  const { doc, theme, linkTargets, onOpenLink } = props
  const onChangeRef = useRef(props.onChange)
  onChangeRef.current = props.onChange

  const onCanvasChange = useCallback((canvas: CanvasData) => onChangeRef.current({ canvas }), [])
  const onBoardChange = useCallback((board: BoardData) => onChangeRef.current({ board }), [])

  return (
    <div className="heft-visual">
      {doc.visualView === 'board' ? (
        <Board board={doc.board} linkTargets={linkTargets} onBoardChange={onBoardChange} onOpenLink={onOpenLink} />
      ) : (
        <Suspense fallback={<div className="hv-loading">Carregando canvas…</div>}>
          <CanvasView canvas={doc.canvas} theme={theme} onChange={onCanvasChange} onOpenLink={onOpenLink} />
        </Suspense>
      )}
    </div>
  )
}
