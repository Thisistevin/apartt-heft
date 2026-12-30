// Leitura e alteração pontual de um arquivo do vault. Só funções puras.
// Imports relativos de propósito: os testes rodam sem os aliases do Vite.
import {
  BOARD_LINK_PREFIX,
  HEFT_VERSION,
  isMarkdownFile,
  markdownDocument,
  newDocument,
  parseDocument,
  type BoardData,
  type HeftDocument
} from '../../shared/types'
import type { FontKey } from '../../shared/palette'

export type ViewMode = 'canvas' | 'text' | 'board'

export interface DocPatch {
  markdown?: string
  elements?: unknown[]
  boards?: Record<string, BoardData>
  /** `null` = volta para a fonte padrão do app */
  font?: FontKey | null
}

export const UNREADABLE = 'Este arquivo não pôde ser lido (JSON inválido). Nada foi alterado: abra no Mac para corrigir.'

function parseObject(raw: string): Record<string, unknown> | null {
  try {
    const data: unknown = JSON.parse(raw)
    return data && typeof data === 'object' && !Array.isArray(data) ? (data as Record<string, unknown>) : null
  } catch {
    return null
  }
}

/** Nunca trata um arquivo corrompido como vazio: gravar por cima apagaria o conteúdo. */
export function readDoc(path: string, raw: string): { doc: HeftDocument; error?: never } | { doc?: never; error: string } {
  if (isMarkdownFile(path)) return { doc: markdownDocument(raw) }
  if (raw.trim() && !parseObject(raw)) return { error: UNREADABLE }
  return { doc: parseDocument(raw) }
}

/**
 * Muda só os campos do patch no JSON original: o que não foi editado (inclusive campos que
 * este app não conhece) continua como estava.
 */
export function patchDoc(path: string, raw: string, patch: DocPatch, now = new Date()): string {
  if (isMarkdownFile(path)) return patch.markdown ?? raw
  const data = raw.trim() ? parseObject(raw) : { ...(newDocument() as unknown as Record<string, unknown>) }
  if (!data) throw new Error(UNREADABLE)
  if (patch.markdown !== undefined) data.markdown = patch.markdown
  if (patch.elements !== undefined) {
    const canvas = (data.canvas ?? { appState: {}, files: {} }) as Record<string, unknown>
    data.canvas = { ...canvas, elements: patch.elements }
  }
  if (patch.boards !== undefined) {
    data.boards = patch.boards
    // v1: o board antigo acabou de virar `boards`, como o app de desktop faz ao gravar
    delete data.board
    delete data.visualView
    data.version = HEFT_VERSION
  }
  if (patch.font === null) delete data.font
  else if (patch.font !== undefined) data.font = patch.font
  data.updatedAt = now.toISOString()
  return JSON.stringify(data, null, 2) + '\n'
}

export interface ElementLike {
  type?: string
  link?: string | null
  isDeleted?: boolean
  x?: number
  y?: number
}

export function boardIdFromLink(link: string | null | undefined): string | null {
  return link && link.startsWith(BOARD_LINK_PREFIX) ? link.slice(BOARD_LINK_PREFIX.length) || null : null
}

/** Ids dos boards, na ordem em que aparecem no canvas (os sem elemento vêm por último). */
export function boardIds(doc: HeftDocument): string[] {
  const placed = (doc.canvas.elements as ElementLike[])
    .filter((e) => !e.isDeleted && e.type === 'embeddable')
    .sort((a, b) => (a.y ?? 0) - (b.y ?? 0) || (a.x ?? 0) - (b.x ?? 0))
    .map((e) => boardIdFromLink(e.link))
    .filter((id): id is string => !!id && !!doc.boards[id])
  return [...new Set([...placed, ...Object.keys(doc.boards)])]
}

/** Há desenho de verdade, além dos retângulos que hospedam boards? */
export function hasDrawing(doc: HeftDocument): boolean {
  return (doc.canvas.elements as ElementLike[]).some(
    (e) => !e.isDeleted && !(e.type === 'embeddable' && boardIdFromLink(e.link))
  )
}

export function availableModes(path: string, doc: HeftDocument): ViewMode[] {
  if (isMarkdownFile(path)) return ['text']
  return boardIds(doc).length ? ['canvas', 'text', 'board'] : ['canvas', 'text']
}

/** Modo de abertura: o último usado neste aparelho; sem ele, o que o arquivo parece ser. */
export function initialMode(path: string, doc: HeftDocument, saved?: string): ViewMode {
  const modes = availableModes(path, doc)
  if (saved && (modes as string[]).includes(saved)) return saved as ViewMode
  if (modes.includes('board') && !hasDrawing(doc) && !doc.markdown.trim()) return 'board'
  if (modes.length === 1) return modes[0]
  return doc.mode === 'markdown' ? 'text' : 'canvas'
}
