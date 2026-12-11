import { indentLess, insertTab } from '@codemirror/commands'
import { EditorSelection, type EditorState, type Text } from '@codemirror/state'
import type { Command, KeyBinding } from '@codemirror/view'

/** Cmd/Ctrl+B e Cmd/Ctrl+I: envolve (ou desembrulha) a seleção com o marcador. */
export function toggleWrap(marker: string): Command {
  const m = marker.length
  return (view) => {
    const { state } = view
    const doc = state.doc
    const charAt = (pos: number): string => (pos >= 0 && pos < doc.length ? doc.sliceString(pos, pos + 1) : '')
    const tr = state.changeByRange((range) => {
      const before = doc.sliceString(Math.max(0, range.from - m), range.from)
      const after = doc.sliceString(range.to, Math.min(doc.length, range.to + m))
      // `*x*` dentro de `**x**` é negrito, não itálico: não desembrulha
      const partOfLonger = m === 1 && (charAt(range.from - 2) === '*' || charAt(range.to + 1) === '*')
      if (before === marker && after === marker && !partOfLonger) {
        return {
          changes: [
            { from: range.from - m, to: range.from },
            { from: range.to, to: range.to + m }
          ],
          range: EditorSelection.range(range.from - m, range.to - m)
        }
      }
      if (range.empty) {
        return {
          changes: { from: range.from, insert: marker + marker },
          range: EditorSelection.cursor(range.from + m)
        }
      }
      return {
        changes: [
          { from: range.from, insert: marker },
          { from: range.to, insert: marker }
        ],
        range: EditorSelection.range(range.from + m, range.to + m)
      }
    })
    view.dispatch(state.update(tr, { scrollIntoView: true, userEvent: 'input' }))
    return true
  }
}

const LIST_LINE = /^([ \t]*)([-*+]|\d+[.)])[ \t]+/

function selectedLines(state: EditorState): number[] {
  const nums = new Set<number>()
  for (const r of state.selection.ranges) {
    for (let n = state.doc.lineAt(r.from).number; n <= state.doc.lineAt(r.to).number; n++) nums.add(n)
  }
  return [...nums].sort((a, b) => a - b)
}

function indentOf(text: string): number {
  return (/^[ \t]*/.exec(text)?.[0] ?? '').replace(/\t/g, '    ').length
}

/** Indentação alvo ao aninhar: alinha ao conteúdo do item acima (necessário em listas numeradas). */
function nestedIndent(doc: Text, lineNo: number): number {
  const cur = indentOf(doc.line(lineNo).text)
  for (let n = lineNo - 1; n >= 1 && n >= lineNo - 200; n--) {
    const text = doc.line(n).text
    const m = LIST_LINE.exec(text)
    if (!m) continue
    const content = m[0].replace(/\t/g, '    ').length
    if (indentOf(text) <= cur) return content > cur ? content : cur + 2
  }
  return cur + 2
}

/** Indentação alvo ao desaninhar: a do item pai (o mais próximo acima com recuo menor). */
function outdentTarget(doc: Text, lineNo: number): number {
  const cur = indentOf(doc.line(lineNo).text)
  for (let n = lineNo - 1; n >= 1 && n >= lineNo - 200; n--) {
    const text = doc.line(n).text
    if (!LIST_LINE.test(text)) continue
    const ind = indentOf(text)
    if (ind < cur) return ind
  }
  return Math.max(0, cur - 2)
}

const listIndent: Command = (view) => {
  const { state } = view
  const lines = selectedLines(state)
  if (!lines.length || !lines.every((n) => LIST_LINE.test(state.doc.line(n).text))) return insertTab(view)
  const changes = lines.map((n) => {
    const line = state.doc.line(n)
    const diff = nestedIndent(state.doc, n) - indentOf(line.text)
    return { from: line.from, insert: ' '.repeat(Math.max(1, diff)) }
  })
  view.dispatch({ changes, userEvent: 'input.indent' })
  return true
}

const listOutdent: Command = (view) => {
  const { state } = view
  const lines = selectedLines(state)
  if (!lines.length || !lines.every((n) => LIST_LINE.test(state.doc.line(n).text))) return indentLess(view)
  const changes = lines.flatMap((n) => {
    const line = state.doc.line(n)
    const lead = /^[ \t]*/.exec(line.text)?.[0] ?? ''
    const remove = Math.min(lead.length, Math.max(1, indentOf(line.text) - outdentTarget(state.doc, n)))
    return remove > 0 ? [{ from: line.from, to: line.from + remove }] : []
  })
  if (changes.length) view.dispatch({ changes, userEvent: 'delete.dedent' })
  return true
}

export const formatKeymap: readonly KeyBinding[] = [
  { key: 'Mod-b', run: toggleWrap('**'), preventDefault: true },
  { key: 'Mod-i', run: toggleWrap('*'), preventDefault: true },
  { key: 'Mod-Shift-h', run: toggleWrap('=='), preventDefault: true },
  { key: 'Tab', run: listIndent },
  { key: 'Shift-Tab', run: listOutdent }
]
