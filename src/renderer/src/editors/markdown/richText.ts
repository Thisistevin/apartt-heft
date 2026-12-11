// Cor e fonte em trechos e blocos do Markdown.
//
// Sintaxes (todas continuam Markdown válido; no GitHub o texto aparece normal):
//   trecho:  <span data-color="blue" data-font="mono">texto</span>   (atributos opcionais)
//   destaque: ==texto==                                              (amarelo)
//   bloco:   Título ou parágrafo <!-- color:blue -->                 (comentário HTML no fim)
//
// Este módulo só tem lógica de texto/estado (parse + edição); a pintura fica em richStyle.ts.

import { syntaxTree } from '@codemirror/language'
import type { ChangeSpec, EditorState, SelectionRange } from '@codemirror/state'
import { COLOR_KEYS, FONTS, type ColorKey, type FontKey } from '@shared/palette'

export type SpanAttr = 'color' | 'font'

export interface SpanAttrs {
  color?: ColorKey
  font?: FontKey
}

/** Um `<span data-color=… data-font=…>…</span>` dentro de uma única linha. */
export interface SpanInfo extends SpanAttrs {
  /** início da tag de abertura / fim da tag de fechamento */
  from: number
  to: number
  /** conteúdo entre as tags */
  innerFrom: number
  innerTo: number
  openTo: number
  closeFrom: number
}

type SyntaxNode = ReturnType<typeof syntaxTree>['topNode']

const FONT_KEYS: string[] = FONTS.map((f) => f.key)
const TOKEN = /<span\b[^<>\n]*>|<\/span\s*>/gi
const ATTR = /\s+data-(color|font)="([a-z]+)"/gi
export const BLOCK_COMMENT = /[ \t]*<!--\s*color:([a-z]+)\s*-->[ \t]*$/
/** marcador de bloco no começo da linha (lista, tarefa, título, citação) que não deve entrar num span */
const LINE_PREFIX = /^[ \t]*(?:>[ \t]*)*(?:(?:[-*+]|\d+[.)])[ \t]+(?:\[[ xX]\][ \t]+)?|#{1,6}[ \t]+)?/

const CODE_NODES = new Set(['InlineCode', 'FencedCode', 'CodeBlock', 'CodeText'])

export function isColorKey(v: string | undefined): v is ColorKey {
  return !!v && (COLOR_KEYS as string[]).includes(v)
}
export function isFontKey(v: string | undefined): v is FontKey {
  return !!v && FONT_KEYS.includes(v)
}

/** true se a posição está dentro de código (inline ou bloco). */
export function inCode(state: EditorState, pos: number): boolean {
  const tree = syntaxTree(state)
  for (let n: ReturnType<typeof tree.resolveInner> | null = tree.resolveInner(pos, 1); n; n = n.parent) {
    if (CODE_NODES.has(n.name)) return true
  }
  return false
}

export function openTag(attrs: SpanAttrs): string {
  if (!attrs.color && !attrs.font) return ''
  let s = '<span'
  if (attrs.color) s += ` data-color="${attrs.color}"`
  if (attrs.font) s += ` data-font="${attrs.font}"`
  return s + '>'
}
const closeTag = (attrs: SpanAttrs): string => (attrs.color || attrs.font ? '</span>' : '')

/** Lê os atributos de uma tag de abertura; null se ela tiver algo que não conhecemos. */
function parseOpen(tag: string): SpanAttrs | null {
  const attrs: SpanAttrs = {}
  const rest = tag.replace(ATTR, (_m, name: string, value: string) => {
    if (name.toLowerCase() === 'color' && isColorKey(value)) attrs.color = value
    else if (name.toLowerCase() === 'font' && isFontKey(value)) attrs.font = value
    else return _m
    return ''
  })
  return /^<span\s*>$/i.test(rest) ? attrs : null
}

/** Spans conhecidos de uma linha, ordenados pela abertura. `skip` filtra tags dentro de código. */
export function parseSpans(text: string, lineFrom: number, skip?: (pos: number) => boolean): SpanInfo[] {
  const out: SpanInfo[] = []
  const stack: Array<{ from: number; to: number; attrs: SpanAttrs } | null> = []
  TOKEN.lastIndex = 0
  let m: RegExpExecArray | null
  while ((m = TOKEN.exec(text))) {
    const start = lineFrom + m.index
    if (skip?.(start)) continue
    if (m[0][1] === '/') {
      const open = stack.pop()
      if (open) {
        out.push({
          ...open.attrs,
          from: open.from,
          to: start + m[0].length,
          innerFrom: open.to,
          innerTo: start,
          openTo: open.to,
          closeFrom: start
        })
      }
    } else {
      const attrs = parseOpen(m[0])
      stack.push(attrs ? { from: start, to: start + m[0].length, attrs } : null)
    }
  }
  return out.sort((a, b) => a.from - b.from)
}

// ---------- seleção -> trechos por linha ----------

/** Quebra uma seleção em trechos de uma linha só, sem marcadores de bloco nem comentário de cor. */
function segmentsOf(state: EditorState, range: SelectionRange): Array<{ from: number; to: number }> {
  const out: Array<{ from: number; to: number }> = []
  const doc = state.doc
  for (let n = doc.lineAt(range.from).number; n <= doc.lineAt(range.to).number; n++) {
    const line = doc.line(n)
    let a = Math.max(range.from, line.from)
    let b = Math.min(range.to, line.to)
    if (a === line.from) a = Math.max(a, line.from + (LINE_PREFIX.exec(line.text)?.[0].length ?? 0))
    const comment = BLOCK_COMMENT.exec(line.text)
    if (comment) b = Math.min(b, line.from + comment.index)
    while (a < b && /\s/.test(doc.sliceString(a, a + 1))) a++
    while (b > a && /\s/.test(doc.sliceString(b - 1, b))) b--
    if (b > a && !inCode(state, a)) out.push({ from: a, to: b })
  }
  return out
}

interface Plan {
  from: number
  to: number
  /** span mais interno que contém todo o trecho */
  container?: SpanInfo
  /** spans inteiramente dentro do trecho */
  covered: SpanInfo[]
}

/** Ajusta o trecho para não cortar spans no meio e acha o span que o contém. */
function plan(state: EditorState, seg: { from: number; to: number }): Plan {
  const line = state.doc.lineAt(seg.from)
  const spans = parseSpans(line.text, line.from, (p) => inCode(state, p))
  let { from: a, to: b } = seg
  const contained = (s: SpanInfo): boolean => a >= s.innerFrom && b <= s.innerTo
  // seleção que pega as tags escondidas das pontas equivale ao conteúdo do span
  for (const s of spans) {
    if (a >= s.from && a <= s.innerFrom && b >= s.innerTo && b <= s.to) {
      a = s.innerFrom
      b = s.innerTo
    }
  }
  for (let changed = true; changed; ) {
    changed = false
    for (const s of spans) {
      const cuts = (p: number): boolean => p > s.from && p < s.to
      if (!contained(s) && (cuts(a) || cuts(b))) {
        const na = Math.min(a, s.from)
        const nb = Math.max(b, s.to)
        if (na !== a || nb !== b) {
          a = na
          b = nb
          changed = true
        }
      }
    }
  }
  let container: SpanInfo | undefined
  for (const s of spans) {
    if (contained(s) && (!container || s.innerTo - s.innerFrom < container.innerTo - container.innerFrom)) {
      container = s
    }
  }
  const covered = spans.filter((s) => s !== container && s.from >= a && s.to <= b)
  return { from: a, to: b, container, covered }
}

/** Atributos do span que cobre a seleção principal (para destacar os botões ativos). */
export function selectionAttrs(state: EditorState): SpanAttrs {
  const range = state.selection.main
  const seg = segmentsOf(state, range)[0]
  if (!seg) return {}
  const c = plan(state, seg).container
  return c ? { color: c.color, font: c.font } : {}
}

/**
 * Define (ou remove, com value = null) a cor ou a fonte da seleção. Envolve cada linha da seleção
 * num `<span>`; dentro de um span existente, só edita os atributos (dividindo o span se a seleção
 * cobrir só parte dele). Spans sem atributos somem.
 */
export function setSpanAttr(state: EditorState, attr: SpanAttr, value: string | null): ChangeSpec[] {
  const changes: Array<{ from: number; to: number; insert: string }> = []
  const withAttr = (base: SpanAttrs): SpanAttrs => {
    const next: SpanAttrs = { ...base }
    if (value === null) delete next[attr]
    else if (attr === 'color' && isColorKey(value)) next.color = value
    else if (attr === 'font' && isFontKey(value)) next.font = value
    return next
  }
  const attrsOf = (s: SpanInfo): SpanAttrs => ({ color: s.color, font: s.font })
  const clean = (a: SpanAttrs): SpanAttrs => ({
    ...(a.color ? { color: a.color } : {}),
    ...(a.font ? { font: a.font } : {})
  })

  for (const range of state.selection.ranges) {
    for (const seg of segmentsOf(state, range)) {
      const p = plan(state, seg)
      // spans dentro do trecho herdam o atributo do novo envoltório: só perdem o próprio valor
      for (const s of p.covered) {
        const own = attrsOf(s)
        delete own[attr]
        const next = clean(own)
        const tag = openTag(next)
        changes.push({ from: s.from, to: s.openTo, insert: tag })
        changes.push({ from: s.closeFrom, to: s.to, insert: closeTag(next) })
      }
      const base = p.container ? clean(attrsOf(p.container)) : {}
      const sel = clean(withAttr(base))
      if (!p.container) {
        if (openTag(sel)) {
          changes.push({ from: p.from, to: p.from, insert: openTag(sel) })
          changes.push({ from: p.to, to: p.to, insert: closeTag(sel) })
        }
        continue
      }
      const c = p.container
      const hasPre = p.from > c.innerFrom
      const hasPost = p.to < c.innerTo
      changes.push({ from: c.from, to: c.openTo, insert: hasPre ? openTag(base) : openTag(sel) })
      if (hasPre) {
        changes.push({ from: p.from, to: p.from, insert: closeTag(base) + openTag(sel) })
      }
      if (hasPost) {
        changes.push({ from: p.to, to: p.to, insert: closeTag(sel) + openTag(base) })
      }
      changes.push({ from: c.closeFrom, to: c.to, insert: hasPost ? closeTag(base) : closeTag(sel) })
    }
  }
  // inserções antes de substituições na mesma posição
  return changes
    .filter((c) => c.from !== c.to || c.insert !== '')
    .sort((x, y) => x.from - y.from || x.to - y.to)
}

// ---------- ==destaque== ----------

export const HIGHLIGHT = /(?<![=\\])==(?=[^\s=])([^=\n]*[^\s=])==(?!=)/g

// ---------- cor de bloco ----------

export interface BlockInfo {
  /** primeira e última linha do conteúdo do bloco (títulos Setext: sem o sublinhado) */
  firstLine: number
  lastLine: number
  /** comentário de cor no fim da última linha, se houver */
  comment?: { from: number; to: number; color: ColorKey }
}

export const BLOCK_NODES = /^(ATXHeading[1-6]|SetextHeading[12]|Paragraph)$/

/** Linhas e comentário de cor de um nó de bloco (título ou parágrafo). */
export function blockOfNode(state: EditorState, n: SyntaxNode): BlockInfo {
  const doc = state.doc
  let lastLine = doc.lineAt(n.to).number
  if (n.name.startsWith('Setext')) {
    const mark = n.getChildren('HeaderMark').pop()
    if (mark) lastLine = Math.max(doc.lineAt(n.from).number, doc.lineAt(mark.from).number - 1)
  }
  const last = doc.line(lastLine)
  const m = BLOCK_COMMENT.exec(last.text)
  const info: BlockInfo = { firstLine: doc.lineAt(n.from).number, lastLine }
  if (m && isColorKey(m[1])) info.comment = { from: last.from + m.index, to: last.to, color: m[1] }
  return info
}

/** Bloco (título ou parágrafo) que contém a posição; null em código, listas vazias etc. */
export function blockAt(state: EditorState, pos: number): BlockInfo | null {
  const tree = syntaxTree(state)
  for (const side of [1, -1] as const) {
    for (let n: SyntaxNode | null = tree.resolveInner(pos, side); n; n = n.parent) {
      if (BLOCK_NODES.test(n.name) && pos >= n.from && pos <= n.to) return blockOfNode(state, n)
    }
  }
  return null
}

/** Define (ou remove, com null) a cor do bloco que contém a posição. */
export function setBlockColor(state: EditorState, pos: number, color: ColorKey | null): ChangeSpec | null {
  const b = blockAt(state, pos)
  if (!b) return null
  const last = state.doc.line(b.lastLine)
  if (b.comment) {
    if (color === null) return { from: b.comment.from, to: b.comment.to }
    return { from: b.comment.from, to: b.comment.to, insert: ` <!-- color:${color} -->` }
  }
  if (color === null) return null
  const end = last.from + last.text.replace(/\s+$/, '').length
  return { from: end, to: last.to, insert: ` <!-- color:${color} -->` }
}
