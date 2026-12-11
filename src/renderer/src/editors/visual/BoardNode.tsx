import { useCallback, useEffect, useSyncExternalStore } from 'react'
import type { BoardData } from '@shared/types'
import { newBoard } from '@shared/types'
import Board from './Board'
import { useBoardEnv } from './boardStore'

/** Ponte entre o elemento `embeddable` do Excalidraw (renderEmbeddable) e o board com esse id. */
export default function BoardNode({ boardId }: { boardId: string }): React.JSX.Element | null {
  const { store, theme, font, linkTargets, onOpenLink, portal } = useBoardEnv()
  const board = useSyncExternalStore(
    store.subscribe,
    useCallback(() => store.get(boardId), [store, boardId])
  )

  // Elemento sem board (ex.: colado de outro sketch): cria um vazio em vez de quebrar.
  useEffect(() => {
    if (!store.get(boardId)) store.set(boardId, newBoard())
  }, [store, boardId, board])

  const onBoardChange = useCallback((b: BoardData) => store.set(boardId, b), [store, boardId])

  if (!board) return null
  return (
    <Board
      boardId={boardId}
      board={board}
      theme={theme}
      docFont={font}
      linkTargets={linkTargets}
      portal={portal}
      onBoardChange={onBoardChange}
      onOpenLink={onOpenLink}
    />
  )
}
