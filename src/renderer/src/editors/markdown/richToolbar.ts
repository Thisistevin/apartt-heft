// Barra flutuante (cor, fonte, B/I/código) sobre a seleção e menu de cor do bloco.

import { StateEffect, StateField, type Extension } from '@codemirror/state'
import { EditorView, keymap, showTooltip, type Tooltip, type TooltipView } from '@codemirror/view'
import { FONTS, PALETTE, type ColorKey, type FontKey } from '@shared/palette'
import { toggleWrap } from './commands'
import { blockAt, selectionAttrs, setBlockColor, setSpanAttr, type SpanAttr } from './richText'

// ---------- estado ----------

/** abre/fecha (ou alterna, sem valor) o menu de cor do bloco */
export const blockMenuEffect = StateEffect.define<boolean | undefined>()
const draggingEffect = StateEffect.define<boolean>()

const blockMenuField = StateField.define<boolean>({
  create: () => false,
  update(open, tr) {
    for (const e of tr.effects) if (e.is(blockMenuEffect)) return e.value ?? !open
    return tr.docChanged || tr.selection ? false : open
  }
})
const draggingField = StateField.define<boolean>({
  create: () => false,
  update(v, tr) {
    for (const e of tr.effects) if (e.is(draggingEffect)) return e.value
    return v
  }
})

// ---------- DOM ----------

function button(cls: string, title: string, onRun: () => void): HTMLButtonElement {
  const b = document.createElement('button')
  b.type = 'button'
  b.className = cls
  b.title = title
  b.setAttribute('aria-label', title)
  // mousedown não pode tirar o foco do editor nem desfazer a seleção
  b.addEventListener('mousedown', (e) => e.preventDefault())
  b.addEventListener('click', (e) => {
    e.preventDefault()
    onRun()
  })
  return b
}

function dots(onPick: (c: ColorKey | null) => void): { root: HTMLElement; set: (active?: string) => void } {
  const root = document.createElement('div')
  root.className = 'cm-hc-group'
  const items: Array<{ el: HTMLElement; key: string }> = []
  const none = button('cm-hc-dot cm-hc-dot-none', 'Sem cor', () => onPick(null))
  root.appendChild(none)
  for (const c of PALETTE) {
    const d = button('cm-hc-dot', c.name, () => onPick(c.key))
    d.style.setProperty('--dot', c.base)
    d.dataset.color = c.key
    root.appendChild(d)
    items.push({ el: d, key: c.key })
  }
  return {
    root,
    set: (active) => {
      for (const i of items) i.el.classList.toggle('cm-hc-active', i.key === active)
      none.classList.toggle('cm-hc-active', false)
    }
  }
}

function applyAttr(view: EditorView, attr: SpanAttr, value: string | null): void {
  const current = selectionAttrs(view.state)[attr]
  const changes = setSpanAttr(view.state, attr, value !== null && current === value ? null : value)
  if (changes.length) view.dispatch({ changes, userEvent: 'input.format' })
  view.focus()
}

function createSelectionToolbar(view: EditorView): TooltipView {
  const dom = document.createElement('div')
  dom.className = 'cm-hc-toolbar'
  dom.setAttribute('role', 'toolbar')
  dom.setAttribute('aria-label', 'Formatar seleção')

  const colors = dots((c) => applyAttr(view, 'color', c))
  dom.appendChild(colors.root)

  const sep = (): HTMLElement => {
    const s = document.createElement('span')
    s.className = 'cm-hc-sep'
    return s
  }
  dom.appendChild(sep())

  const fontButtons = new Map<FontKey, HTMLElement>()
  const fontGroup = document.createElement('div')
  fontGroup.className = 'cm-hc-group'
  for (const f of FONTS) {
    const b = button('cm-hc-btn cm-hc-font', f.name, () => applyAttr(view, 'font', f.key))
    b.textContent = 'Aa'
    b.style.fontFamily = f.css
    fontButtons.set(f.key, b)
    fontGroup.appendChild(b)
  }
  dom.appendChild(fontGroup)
  dom.appendChild(sep())

  const fmt = document.createElement('div')
  fmt.className = 'cm-hc-group'
  const mk = (label: string, title: string, marker: string, cls: string): void => {
    const b = button(`cm-hc-btn ${cls}`, title, () => {
      toggleWrap(marker)(view)
      view.focus()
    })
    b.textContent = label
    fmt.appendChild(b)
  }
  mk('B', 'Negrito (Ctrl/Cmd+B)', '**', 'cm-hc-bold')
  mk('I', 'Itálico (Ctrl/Cmd+I)', '*', 'cm-hc-italic')
  mk('</>', 'Código', '`', 'cm-hc-code')
  dom.appendChild(fmt)

  const refresh = (): void => {
    const a = selectionAttrs(view.state)
    colors.set(a.color)
    for (const [k, el] of fontButtons) el.classList.toggle('cm-hc-active', a.font === k)
  }
  refresh()
  return { dom, update: refresh }
}

function createBlockMenu(view: EditorView): TooltipView {
  const dom = document.createElement('div')
  dom.className = 'cm-hc-toolbar cm-hc-blockmenu'
  dom.setAttribute('role', 'toolbar')
  dom.setAttribute('aria-label', 'Cor do bloco')
  const label = document.createElement('span')
  label.className = 'cm-hc-label'
  label.textContent = 'Bloco'
  dom.appendChild(label)
  const colors = dots((c) => {
    const pos = view.state.selection.main.head
    const current = blockAt(view.state, pos)?.comment?.color
    const change = setBlockColor(view.state, pos, c !== null && c === current ? null : c)
    if (change) view.dispatch({ changes: change, userEvent: 'input.format' })
    else view.dispatch({ effects: blockMenuEffect.of(false) })
    view.focus()
  })
  dom.appendChild(colors.root)
  const refresh = (): void => colors.set(blockAt(view.state, view.state.selection.main.head)?.comment?.color)
  refresh()
  return { dom, update: refresh }
}

// ---------- tooltips ----------

const selectionTooltip = showTooltip.compute(['selection', draggingField], (state): Tooltip | null => {
  if (state.field(draggingField)) return null
  const r = state.selection.main
  if (r.empty || !state.sliceDoc(r.from, r.to).trim()) return null
  return { pos: r.from, above: true, strictSide: true, arrow: false, create: createSelectionToolbar }
})

const blockTooltip = showTooltip.compute([blockMenuField, 'selection'], (state): Tooltip | null => {
  if (!state.field(blockMenuField)) return null
  const r = state.selection.main
  if (!r.empty || !blockAt(state, r.head)) return null
  return { pos: state.doc.lineAt(r.head).from, above: true, strictSide: true, arrow: false, create: createBlockMenu }
})

/** esconde a barra enquanto o mouse arrasta a seleção */
const dragTracking = EditorView.domEventHandlers({
  mousedown(event, view) {
    if (event.button !== 0 || (event.target instanceof Element && event.target.closest('.cm-tooltip'))) return false
    view.dispatch({ effects: draggingEffect.of(true) })
    const done = (): void => {
      window.removeEventListener('mouseup', done, true)
      if (view.dom.isConnected) view.dispatch({ effects: draggingEffect.of(false) })
    }
    window.addEventListener('mouseup', done, true)
    return false
  }
})

export function richToolbar(): Extension {
  return [
    blockMenuField,
    draggingField,
    dragTracking,
    selectionTooltip,
    blockTooltip,
    keymap.of([
      {
        key: 'Escape',
        run: (view) => {
          if (!view.state.field(blockMenuField)) return false
          view.dispatch({ effects: blockMenuEffect.of(false) })
          return true
        }
      }
    ])
  ]
}
