// Pintura de cor/fonte: <span data-color data-font>, ==destaque== e cor de bloco (<!-- color:x -->).
// Fora da linha ativa as tags somem; na linha ativa ficam esmaecidas. As cores de cada tema vêm
// das classes geradas em theme.ts (.cm-hc-<cor>, .cm-hb-<cor>, .cm-hf-<fonte>).

import { syntaxTree } from '@codemirror/language'
import type { Extension, Range } from '@codemirror/state'
import {
  Decoration,
  ViewPlugin,
  WidgetType,
  type DecorationSet,
  type EditorView,
  type ViewUpdate
} from '@codemirror/view'
import type { ColorKey } from '@shared/palette'
import { touchesSelection } from './livePreview'
import { blockMenuEffect } from './richToolbar'
import { BLOCK_NODES, HIGHLIGHT, blockAt, blockOfNode, inCode, parseSpans } from './richText'

const hidden = Decoration.replace({})
const markerMark = Decoration.mark({ class: 'cm-md-mark' })
const decoCache = new Map<string, Decoration>()
function mark(cls: string): Decoration {
  let d = decoCache.get('m' + cls)
  if (!d) decoCache.set('m' + cls, (d = Decoration.mark({ class: cls })))
  return d
}
function line(cls: string): Decoration {
  let d = decoCache.get('l' + cls)
  if (!d) decoCache.set('l' + cls, (d = Decoration.line({ class: cls })))
  return d
}

/** botão discreto na margem esquerda da linha ativa: abre o menu de cor do bloco */
class BlockButton extends WidgetType {
  constructor(readonly color: ColorKey | undefined) {
    super()
  }
  eq(other: WidgetType): boolean {
    return other instanceof BlockButton && other.color === this.color
  }
  toDOM(view: EditorView): HTMLElement {
    const el = document.createElement('span')
    el.className = 'cm-hb-btn' + (this.color ? ` cm-hb-btn-${this.color}` : '')
    el.contentEditable = 'false'
    el.title = 'Cor do bloco'
    el.setAttribute('role', 'button')
    el.setAttribute('aria-label', 'Cor do bloco')
    el.addEventListener('mousedown', (e) => {
      e.preventDefault()
      view.dispatch({ effects: blockMenuEffect.of(undefined) })
    })
    return el
  }
  ignoreEvent(): boolean {
    return true
  }
}

function build(view: EditorView): DecorationSet {
  const { state } = view
  const doc = state.doc
  const out: Range<Decoration>[] = []
  const skip = (pos: number): boolean => inCode(state, pos)

  // ----- trechos: <span …> e ==destaque== -----
  for (const { from, to } of view.visibleRanges) {
    for (let pos = from; pos <= to; ) {
      const ln = doc.lineAt(pos)
      pos = ln.to + 1
      const hasSpan = ln.text.includes('<span')
      const hasHl = ln.text.includes('==')
      if (!hasSpan && !hasHl) continue
      const active = touchesSelection(state, ln.from, ln.to)
      const tag = (a: number, b: number): void => {
        if (b > a) out.push(active ? markerMark.range(a, b) : hidden.range(a, b))
      }
      if (hasSpan) {
        for (const s of parseSpans(ln.text, ln.from, skip)) {
          tag(s.from, s.openTo)
          tag(s.closeFrom, s.to)
          if (s.innerTo > s.innerFrom && (s.color || s.font)) {
            const cls = ['cm-hs', s.color ? `cm-hc cm-hc-${s.color}` : '', s.font ? `cm-hf-${s.font}` : '']
            out.push(mark(cls.filter(Boolean).join(' ')).range(s.innerFrom, s.innerTo))
          }
        }
      }
      if (hasHl) {
        HIGHLIGHT.lastIndex = 0
        let m: RegExpExecArray | null
        while ((m = HIGHLIGHT.exec(ln.text))) {
          const start = ln.from + m.index
          if (skip(start)) continue
          const end = start + m[0].length
          tag(start, start + 2)
          tag(end - 2, end)
          out.push(mark('cm-hs cm-hc cm-hc-yellow').range(start + 2, end - 2))
        }
      }
    }
  }

  // ----- blocos coloridos -----
  const painted = new Set<number>()
  for (const { from, to } of view.visibleRanges) {
    syntaxTree(state).iterate({
      from,
      to,
      enter: (node) => {
        if (!BLOCK_NODES.test(node.name)) return
        const b = blockOfNode(state, node.node)
        if (!b.comment || painted.has(b.firstLine)) return
        painted.add(b.firstLine)
        const first = doc.line(b.firstLine)
        const lastLn = doc.line(b.lastLine)
        const active = touchesSelection(state, first.from, lastLn.to)
        for (let n = b.firstLine; n <= b.lastLine; n++) {
          let cls = `cm-hb cm-hb-${b.comment.color}`
          if (n === b.firstLine) cls += ' cm-hb-first'
          if (n === b.lastLine) cls += ' cm-hb-last'
          out.push(line(cls).range(doc.line(n).from))
        }
        if (b.comment.to > b.comment.from) {
          out.push(active ? markerMark.range(b.comment.from, b.comment.to) : hidden.range(b.comment.from, b.comment.to))
        }
      }
    })
  }

  // ----- botão de cor do bloco, na linha do cursor -----
  const sel = state.selection
  if (view.hasFocus && sel.ranges.length === 1 && sel.main.empty) {
    const ln = doc.lineAt(sel.main.head)
    const block = ln.text.trim() ? blockAt(state, sel.main.head) : null
    if (block && !skip(ln.from)) {
      out.push(
        Decoration.widget({ widget: new BlockButton(block.comment?.color), side: -1 }).range(ln.from)
      )
    }
  }
  return Decoration.set(out, true)
}

const plugin = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet
    constructor(view: EditorView) {
      this.decorations = build(view)
    }
    update(u: ViewUpdate): void {
      if (
        u.docChanged ||
        u.selectionSet ||
        u.viewportChanged ||
        u.focusChanged ||
        syntaxTree(u.startState) !== syntaxTree(u.state)
      ) {
        this.decorations = build(u.view)
      }
    }
  },
  { decorations: (v) => v.decorations }
)

export function richStyle(): Extension {
  return plugin
}
