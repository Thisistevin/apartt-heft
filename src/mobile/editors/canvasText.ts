// Texto no canvas, sem o editor do Excalidraw: achar o que foi tocado, editar e adicionar.
// Só funções puras; a medição (restoreElements) é injetada. Só `elements` muda.
import { boardIdFromLink } from '../lib/doc'

export interface CanvasEl {
  id: string
  type: string
  x: number
  y: number
  width: number
  height: number
  angle?: number
  isDeleted?: boolean
  locked?: boolean
  link?: string | null
  backgroundColor?: string
  boundElements?: { id: string; type: string }[] | null
  containerId?: string | null
  text?: string
  originalText?: string
  fontSize?: number
  fontFamily?: number
  lineHeight?: number
  textAlign?: string
  verticalAlign?: string
  index?: string | null
  version?: number
  versionNonce?: number
  updated?: number
  [other: string]: unknown
}

/** `restoreElements` com `refreshDimensions`: devolve os elementos com o texto quebrado e medido. */
export type Measure = (elements: CanvasEl[]) => CanvasEl[]

export type Hit = { kind: 'text'; id: string } | { kind: 'board'; boardId: string } | { kind: 'locked' } | null

const SHAPES = ['rectangle', 'ellipse', 'diamond']
/** mesmo respiro do Excalidraw entre o texto e o contêiner */
const PADDING = 5

function contains(el: CanvasEl, x: number, y: number, slack: number): boolean {
  const hw = el.width / 2
  const hh = el.height / 2
  const cx = el.x + hw
  const cy = el.y + hh
  // desfaz a rotação do elemento no ponto tocado
  const cos = Math.cos(-(el.angle ?? 0))
  const sin = Math.sin(-(el.angle ?? 0))
  const dx = (x - cx) * cos - (y - cy) * sin
  const dy = (x - cx) * sin + (y - cy) * cos
  const rx = hw + slack
  const ry = hh + slack
  if (rx <= 0 || ry <= 0) return false
  if (el.type === 'ellipse') return (dx / rx) ** 2 + (dy / ry) ** 2 <= 1
  if (el.type === 'diamond') return Math.abs(dx) / rx + Math.abs(dy) / ry <= 1
  return Math.abs(dx) <= rx && Math.abs(dy) <= ry
}

const textHit = (el: CanvasEl): Hit => (el.locked ? { kind: 'locked' } : { kind: 'text', id: el.id })

/** O que está no ponto (coordenadas da cena), do elemento de cima para o de baixo. */
export function hitTest(elements: CanvasEl[], x: number, y: number, slack = 0): Hit {
  const live = elements.filter((e) => !e.isDeleted)
  for (let i = live.length - 1; i >= 0; i--) {
    const el = live[i]
    if (!contains(el, x, y, 0)) continue
    if (el.type === 'text') return textHit(el)
    if (el.type === 'embeddable') {
      const boardId = boardIdFromLink(el.link)
      return boardId ? { kind: 'board', boardId } : null
    }
    if (el.type === 'image') return null
    if (!SHAPES.includes(el.type)) continue
    const label = live.find((t) => t.type === 'text' && t.containerId === el.id)
    if (label) return textHit(label)
    // forma preenchida esconde o que está embaixo; só contorno, não
    if (el.backgroundColor && el.backgroundColor !== 'transparent') return null
  }
  // dedo perto de um texto pequeno
  for (let i = live.length - 1; slack > 0 && i >= 0; i--) {
    if (live[i].type === 'text' && contains(live[i], x, y, slack)) return textHit(live[i])
  }
  return null
}

const nonce = (): number => Math.floor(Math.random() * 2 ** 31)

function bump<T extends CanvasEl>(el: T, patch: Partial<CanvasEl>): T {
  return { ...el, ...patch, version: (el.version ?? 1) + 1, versionNonce: nonce(), updated: Date.now() }
}

/** Área útil do texto dentro da forma (mesmas contas do Excalidraw). */
function boundBox(c: CanvasEl): { x: number; y: number; width: number; height: number } {
  if (c.type === 'ellipse') {
    const off = (size: number): number => (size / 2) * (1 - Math.SQRT2 / 2)
    return {
      x: c.x + PADDING + off(c.width),
      y: c.y + PADDING + off(c.height),
      width: Math.round((c.width / 2) * Math.SQRT2) - PADDING * 2,
      height: Math.round((c.height / 2) * Math.SQRT2) - PADDING * 2
    }
  }
  if (c.type === 'diamond') {
    return {
      x: c.x + PADDING + c.width / 4,
      y: c.y + PADDING + c.height / 4,
      width: Math.round(c.width / 2) - PADDING * 2,
      height: Math.round(c.height / 2) - PADDING * 2
    }
  }
  return { x: c.x + PADDING, y: c.y + PADDING, width: c.width - PADDING * 2, height: c.height - PADDING * 2 }
}

/** Altura que a forma precisa ter para o texto caber. */
function containerHeight(type: string, textHeight: number): number {
  const height = Math.ceil(textHeight)
  if (type === 'ellipse') return Math.round(((height + PADDING * 2) / Math.SQRT2) * 2)
  if (type === 'diamond') return 2 * (height + PADDING * 2)
  return height + PADDING * 2
}

export function cleanText(text: string): string {
  return text.replace(/\r\n?/g, '\n').replace(/\t/g, '        ').replace(/\s+$/, '')
}

/**
 * Troca o texto de um elemento. Texto vazio não apaga nada (excluir elementos fica para o Mac).
 * Devolve o mesmo array quando não há o que mudar.
 */
export function editText(elements: CanvasEl[], id: string, input: string, measure: Measure): CanvasEl[] {
  const target = elements.find((e) => e.id === id && !e.isDeleted && e.type === 'text')
  const text = cleanText(input)
  if (!target || !text.trim() || text === cleanText(target.originalText ?? target.text ?? '')) return elements
  const container = target.containerId ? elements.find((e) => e.id === target.containerId && !e.isDeleted) : undefined
  const probe: CanvasEl = { ...target, text, originalText: text }
  const scene = container ? [{ ...container, boundElements: [{ type: 'text', id }] }, probe] : [probe]
  const measured = measure(structuredClone(scene)).find((e) => e.id === id)
  if (!measured) return elements
  const { width, height } = measured
  let { x, y } = measured
  let grown: CanvasEl | undefined

  if (container && SHAPES.includes(container.type)) {
    if (height > boundBox(container).height) {
      grown = bump(container, { height: containerHeight(container.type, height) })
    }
    const box = boundBox(grown ?? container)
    x =
      target.textAlign === 'left'
        ? box.x
        : target.textAlign === 'right'
          ? box.x + box.width - width
          : box.x + box.width / 2 - width / 2
    y =
      target.verticalAlign === 'top'
        ? box.y
        : target.verticalAlign === 'bottom'
          ? box.y + box.height - height
          : box.y + box.height / 2 - height / 2
  } else if (container) {
    // rótulo de seta: continua centrado no mesmo ponto
    x = target.x + target.width / 2 - width / 2
    y = target.y + target.height / 2 - height / 2
  }

  const next = bump(target, { text: measured.text, originalText: text, width, height, x, y })
  return elements.map((e) => (e.id === id ? next : grown && e.id === grown.id ? grown : e))
}

/** altura de linha de cada família de fonte do Excalidraw */
const LINE_HEIGHTS: Record<number, number> = { 1: 1.25, 2: 1.15, 3: 1.2, 5: 1.25, 6: 1.35, 7: 1.15, 8: 1.25, 9: 1.15 }

export interface NewTextStyle {
  fontSize: number
  fontFamily: number
  color: string
}

/** Texto solto, com o começo da primeira linha no ponto tocado. */
export function addText(
  elements: CanvasEl[],
  at: { x: number; y: number },
  input: string,
  style: NewTextStyle,
  measure: Measure,
  id: string
): CanvasEl[] {
  const text = cleanText(input)
  if (!text.trim()) return elements
  const lineHeight = LINE_HEIGHTS[style.fontFamily] ?? 1.25
  const line = style.fontSize * lineHeight
  const element: CanvasEl = {
    id,
    type: 'text',
    x: at.x,
    y: at.y - line / 2,
    // provisório: o restoreElements descarta elementos sem tamanho
    width: style.fontSize,
    height: line,
    angle: 0,
    strokeColor: style.color,
    backgroundColor: 'transparent',
    fillStyle: 'solid',
    strokeWidth: 2,
    strokeStyle: 'solid',
    roughness: 1,
    opacity: 100,
    groupIds: [],
    frameId: null,
    roundness: null,
    index: null,
    seed: nonce(),
    version: 1,
    versionNonce: nonce(),
    isDeleted: false,
    boundElements: null,
    updated: Date.now(),
    link: null,
    locked: false,
    text,
    originalText: text,
    fontSize: style.fontSize,
    fontFamily: style.fontFamily,
    textAlign: 'left',
    verticalAlign: 'top',
    containerId: null,
    autoResize: true,
    lineHeight
  }
  // medido junto com a cena, para o índice de ordem sair depois do último elemento
  const scene = structuredClone([...elements.filter((e) => !e.isDeleted), element])
  const measured = measure(scene).find((e) => e.id === id)
  if (!measured) return elements
  return [
    ...elements,
    { ...element, width: measured.width, height: measured.height, x: measured.x, y: measured.y, index: measured.index ?? null }
  ]
}
