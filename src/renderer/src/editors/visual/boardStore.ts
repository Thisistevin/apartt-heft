import { createContext, useContext } from 'react'
import type { BoardData } from '@shared/types'
import type { FontKey } from '@shared/palette'
import type { Theme } from '../types'

/**
 * Fonte única dos boards enquanto o editor está aberto. Os boards ficam FORA do estado do
 * Excalidraw (ele só guarda o elemento `embeddable` com o link `heft-board://<id>`); o
 * componente do board assina esta store por id e as alterações sobem para o documento.
 */
export class BoardStore {
  boards: Record<string, BoardData>
  private listeners = new Set<() => void>()
  /** chamada a cada alteração feita pela UI (não em `replaceAll`) */
  onLocalChange: (() => void) | null = null

  constructor(initial: Record<string, BoardData>) {
    this.boards = { ...initial }
  }

  get = (id: string): BoardData | undefined => this.boards[id]

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn)
    return () => {
      this.listeners.delete(fn)
    }
  }

  /** Grava um board (alteração do usuário) e avisa assinantes e persistência. */
  set(id: string, board: BoardData): void {
    if (this.boards[id] === board) return
    this.boards = { ...this.boards, [id]: board }
    this.emit()
    this.onLocalChange?.()
  }

  /** Troca tudo (documento recarregado de fora). Não dispara persistência. */
  replaceAll(boards: Record<string, BoardData>): void {
    this.boards = { ...boards }
    this.emit()
  }

  private emit(): void {
    this.listeners.forEach((fn) => fn())
  }
}

/** Contexto que o Excalidraw repassa (via `renderEmbeddable`) aos componentes de board. */
export interface BoardEnv {
  store: BoardStore
  theme: Theme
  /** fonte efetiva do documento */
  font: FontKey
  linkTargets: string[]
  onOpenLink: (target: string) => void
  /** contêiner (fora do Excalidraw) onde modais são desenhados, sem escala de zoom */
  portal: HTMLElement | null
}

export const BoardEnvContext = createContext<BoardEnv | null>(null)

export function useBoardEnv(): BoardEnv {
  const env = useContext(BoardEnvContext)
  if (!env) throw new Error('BoardEnvContext ausente')
  return env
}
