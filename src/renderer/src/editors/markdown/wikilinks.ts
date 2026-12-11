import { autocompletion, type CompletionContext, type CompletionResult } from '@codemirror/autocomplete'
import { syntaxTree } from '@codemirror/language'
import type { Extension, Range } from '@codemirror/state'
import { Decoration, EditorView, ViewPlugin, type DecorationSet, type ViewUpdate } from '@codemirror/view'
import { touchesSelection } from './livePreview'

export interface WikilinkOptions {
  /** títulos disponíveis (lido a cada uso: pode mudar sem recriar o editor) */
  getTargets: () => string[]
  onOpen: (target: string) => void
}

const WIKILINK = /\[\[([^\[\]\n]+?)\]\]/g
const CODE_NODES = new Set(['InlineCode', 'FencedCode', 'CodeBlock', 'CodeText'])

const hidden = Decoration.replace({})
const markerMark = Decoration.mark({ class: 'cm-md-mark' })

function build(view: EditorView, getTargets: () => string[]): DecorationSet {
  const { state } = view
  const tree = syntaxTree(state)
  const known = new Set(getTargets().map((t) => t.trim().toLowerCase()))
  const out: Range<Decoration>[] = []

  const inCode = (pos: number): boolean => {
    for (let n: ReturnType<typeof tree.resolveInner> | null = tree.resolveInner(pos, 1); n; n = n.parent) {
      if (CODE_NODES.has(n.name)) return true
    }
    return false
  }

  for (const { from, to } of view.visibleRanges) {
    for (let pos = from; pos <= to; ) {
      const line = state.doc.lineAt(pos)
      pos = line.to + 1
      if (!line.text.includes('[[')) continue
      const active = touchesSelection(state, line.from, line.to)
      WIKILINK.lastIndex = 0
      let m: RegExpExecArray | null
      while ((m = WIKILINK.exec(line.text))) {
        const start = line.from + m.index
        const end = start + m[0].length
        if (inCode(start)) continue
        const [targetPart, ...rest] = m[1].split('|')
        const alias = rest.join('|')
        const target = targetPart.split('#')[0].trim()
        if (!target) continue
        const hasAlias = alias.trim().length > 0
        const innerFrom = start + 2
        // parte visível: apelido, ou o texto antes do `|`
        const shownFrom = hasAlias ? innerFrom + targetPart.length + 1 : innerFrom
        const shownTo = end - 2
        const cls = known.has(target.toLowerCase()) ? 'cm-wikilink' : 'cm-wikilink cm-wikilink-missing'
        const attributes: Record<string, string> = { 'data-wikilink': target }
        if (active) attributes['data-active'] = '1'
        if (active) {
          out.push(Decoration.mark({ class: cls, attributes }).range(start, end))
          out.push(markerMark.range(start, start + 2))
          out.push(markerMark.range(end - 2, end))
        } else {
          out.push(hidden.range(start, shownFrom))
          out.push(Decoration.mark({ class: cls, attributes }).range(shownFrom, shownTo))
          out.push(hidden.range(shownTo, end))
        }
      }
    }
  }
  return Decoration.set(out, true)
}

export function wikilinks(opts: WikilinkOptions): Extension {
  const plugin = ViewPlugin.fromClass(
    class {
      decorations: DecorationSet
      constructor(view: EditorView) {
        this.decorations = build(view, opts.getTargets)
      }
      update(u: ViewUpdate): void {
        if (
          u.docChanged ||
          u.selectionSet ||
          u.viewportChanged ||
          syntaxTree(u.startState) !== syntaxTree(u.state)
        ) {
          this.decorations = build(u.view, opts.getTargets)
        }
      }
    },
    { decorations: (v) => v.decorations }
  )

  const clicks = EditorView.domEventHandlers({
    mousedown(event) {
      if (event.button !== 0 || !(event.target instanceof Element)) return false
      const el = event.target.closest<HTMLElement>('[data-wikilink]')
      if (!el) return false
      if (el.dataset.active === '1' && !(event.metaKey || event.ctrlKey)) return false
      const target = el.dataset.wikilink
      if (!target) return false
      event.preventDefault()
      opts.onOpen(target)
      return true
    }
  })

  const complete = (ctx: CompletionContext): CompletionResult | null => {
    const m = ctx.matchBefore(/\[\[[^\[\]|#\n]*/)
    if (!m) return null
    const targets = [...new Set(opts.getTargets().map((t) => t.trim()).filter(Boolean))]
    return {
      from: m.from + 2,
      filter: true,
      validFor: /^[^\[\]|#\n]*$/,
      options: targets.map((t) => ({
        label: t,
        type: 'text',
        apply: (view: EditorView, _c: unknown, from: number, to: number) => {
          const insert = t + ']]'
          // se já existem `]]` logo após o cursor, reaproveita
          const end = view.state.sliceDoc(to, to + 2) === ']]' ? to + 2 : to
          view.dispatch({
            changes: { from, to: end, insert },
            selection: { anchor: from + insert.length },
            userEvent: 'input.complete'
          })
        }
      }))
    }
  }

  return [plugin, clicks, autocompletion({ override: [complete], icons: false })]
}
