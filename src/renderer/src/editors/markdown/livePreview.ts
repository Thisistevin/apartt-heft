import { syntaxTree } from '@codemirror/language'
import { EditorState, StateField, type Extension, type Range } from '@codemirror/state'
import {
  Decoration,
  EditorView,
  ViewPlugin,
  WidgetType,
  type DecorationSet,
  type ViewUpdate
} from '@codemirror/view'

/** true se alguma seleção/cursor toca as linhas que contêm [from, to]. */
export function touchesSelection(state: EditorState, from: number, to: number): boolean {
  const a = state.doc.lineAt(from).from
  const b = state.doc.lineAt(to).to
  for (const r of state.selection.ranges) if (r.from <= b && r.to >= a) return true
  return false
}

/** Só abrimos fora do app URLs http(s) e mailto. */
export function externalHref(raw: string): string | null {
  const s = raw.trim().replace(/^<|>$/g, '')
  if (/^(https?:\/\/|mailto:)\S+$/i.test(s)) return s
  if (/^www\.\S+\.\S+$/i.test(s)) return 'https://' + s
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) return 'mailto:' + s
  return null
}

const IMAGE_URL = /^(https?:\/\/|data:image\/)/i

// ---------- widgets ----------

class BulletWidget extends WidgetType {
  eq(other: WidgetType): boolean {
    return other instanceof BulletWidget
  }
  toDOM(): HTMLElement {
    const el = document.createElement('span')
    el.className = 'cm-md-bullet'
    el.textContent = '•'
    return el
  }
}

class CheckboxWidget extends WidgetType {
  constructor(readonly checked: boolean) {
    super()
  }
  eq(other: WidgetType): boolean {
    return other instanceof CheckboxWidget && other.checked === this.checked
  }
  toDOM(view: EditorView): HTMLElement {
    const input = document.createElement('input')
    input.type = 'checkbox'
    input.className = 'cm-md-checkbox'
    input.checked = this.checked
    input.tabIndex = -1
    input.setAttribute('aria-label', 'Alternar tarefa')
    input.addEventListener('mousedown', (e) => {
      e.preventDefault()
      const pos = view.posAtDOM(input)
      const m = /^\[( |x|X)\]$/.exec(view.state.sliceDoc(pos, pos + 3))
      if (!m) return
      view.dispatch({
        changes: { from: pos + 1, to: pos + 2, insert: m[1] === ' ' ? 'x' : ' ' },
        userEvent: 'input.toggle'
      })
    })
    // o clique nativo alternaria o checkbox por conta própria: o documento é a fonte da verdade
    input.addEventListener('click', (e) => e.preventDefault())
    return input
  }
}

class ImageWidget extends WidgetType {
  constructor(
    readonly src: string,
    readonly alt: string
  ) {
    super()
  }
  eq(other: WidgetType): boolean {
    return other instanceof ImageWidget && other.src === this.src && other.alt === this.alt
  }
  get estimatedHeight(): number {
    return 180
  }
  toDOM(view: EditorView): HTMLElement {
    const wrap = document.createElement('div')
    wrap.className = 'cm-md-image'
    const img = document.createElement('img')
    img.src = this.src
    img.alt = this.alt
    img.loading = 'lazy'
    img.draggable = false
    img.addEventListener('load', () => view.requestMeasure())
    img.addEventListener('error', () => {
      wrap.classList.add('cm-md-image-error')
      wrap.textContent = `Não foi possível carregar a imagem${this.alt ? `: ${this.alt}` : ''}`
      view.requestMeasure()
    })
    wrap.appendChild(img)
    // clicar na imagem leva o cursor ao texto dela (revela a sintaxe)
    wrap.addEventListener('mousedown', (e) => {
      e.preventDefault()
      view.dispatch({ selection: { anchor: view.posAtDOM(wrap) } })
      view.focus()
    })
    return wrap
  }
}

const bulletWidget = new BulletWidget()
const hidden = Decoration.replace({})
const markerMark = Decoration.mark({ class: 'cm-md-mark' })
const lineDecos = new Map<string, Decoration>()
function lineDeco(cls: string): Decoration {
  let d = lineDecos.get(cls)
  if (!d) lineDecos.set(cls, (d = Decoration.line({ class: cls })))
  return d
}
const markDecos = new Map<string, Decoration>()
function markDeco(cls: string): Decoration {
  let d = markDecos.get(cls)
  if (!d) markDecos.set(cls, (d = Decoration.mark({ class: cls })))
  return d
}

// ---------- decorações inline/linha (ViewPlugin) ----------

function build(view: EditorView): DecorationSet {
  const { state } = view
  const doc = state.doc
  const out: Range<Decoration>[] = []

  const hide = (from: number, to: number): void => {
    if (to > from) out.push(hidden.range(from, to))
  }
  /** marcador: some fora da linha ativa, fica apagado nela */
  const marker = (from: number, to: number, active: boolean): void => {
    if (to <= from) return
    out.push(active ? markerMark.range(from, to) : hidden.range(from, to))
  }
  /** marcador + espaço que o segue (`# `, `> `) */
  const markerSpace = (from: number, to: number, active: boolean): void => {
    const end = doc.sliceString(to, to + 1) === ' ' ? to + 1 : to
    if (active) marker(from, to, true)
    else hide(from, end)
  }
  const lineAt = (pos: number): { from: number; to: number } => doc.lineAt(pos)
  const eachLine = (from: number, to: number, fn: (lineFrom: number) => void, lo: number, hi: number): void => {
    for (let pos = Math.max(from, lo); pos <= Math.min(to, hi); ) {
      const l = doc.lineAt(pos)
      fn(l.from)
      pos = l.to + 1
    }
  }
  const linkMark = (from: number, to: number, href: string, active: boolean): void => {
    if (to <= from) return
    out.push(
      Decoration.mark({
        class: 'cm-md-link',
        attributes: active ? { 'data-href': href, 'data-active': '1' } : { 'data-href': href }
      }).range(from, to)
    )
  }

  const tree = syntaxTree(state)
  for (const { from: vFrom, to: vTo } of view.visibleRanges) {
    tree.iterate({
      from: vFrom,
      to: vTo,
      enter: (node) => {
        const name = node.name
        const h = /^ATXHeading([1-6])$/.exec(name)
        if (h) {
          out.push(lineDeco(`cm-md-h${h[1]}`).range(lineAt(node.from).from))
          const active = touchesSelection(state, node.from, node.to)
          for (const m of node.node.getChildren('HeaderMark')) {
            if (m.from === node.from) markerSpace(m.from, m.to, active)
            else marker(m.from, m.to, active)
          }
          return
        }
        switch (name) {
          case 'SetextHeading1':
          case 'SetextHeading2': {
            out.push(lineDeco(`cm-md-h${name.slice(-1)}`).range(lineAt(node.from).from))
            for (const m of node.node.getChildren('HeaderMark')) {
              out.push(lineDeco('cm-md-setext-underline').range(lineAt(m.from).from))
              out.push(markerMark.range(m.from, m.to))
            }
            return
          }
          case 'StrongEmphasis':
          case 'Emphasis':
          case 'Strikethrough':
          case 'InlineCode': {
            const cls =
              name === 'StrongEmphasis'
                ? 'cm-md-strong'
                : name === 'Emphasis'
                  ? 'cm-md-em'
                  : name === 'Strikethrough'
                    ? 'cm-md-strike'
                    : 'cm-md-code'
            out.push(markDeco(cls).range(node.from, node.to))
            const active = touchesSelection(state, node.from, node.to)
            const markName =
              name === 'InlineCode' ? 'CodeMark' : name === 'Strikethrough' ? 'StrikethroughMark' : 'EmphasisMark'
            for (const m of node.node.getChildren(markName)) marker(m.from, m.to, active)
            return
          }
          case 'Link': {
            const url = node.node.getChild('URL')
            const marks = node.node.getChildren('LinkMark')
            if (!url || marks.length < 2) return // [[wikilink]], [ref], [atalho]: não é link com URL
            const active = touchesSelection(state, node.from, node.to)
            const href = externalHref(state.sliceDoc(url.from, url.to))
            if (href) linkMark(marks[0].to, marks[1].from, href, active)
            else out.push(markDeco('cm-md-link cm-md-link-local').range(marks[0].to, marks[1].from))
            marker(marks[0].from, marks[0].to, active)
            marker(marks[1].from, node.to, active)
            return
          }
          case 'Autolink': {
            const url = node.node.getChild('URL')
            const marks = node.node.getChildren('LinkMark')
            const active = touchesSelection(state, node.from, node.to)
            if (url) {
              const href = externalHref(state.sliceDoc(url.from, url.to))
              if (href) linkMark(url.from, url.to, href, active)
            }
            for (const m of marks) marker(m.from, m.to, active)
            return false
          }
          case 'URL': {
            const parent = node.node.parent?.name
            if (parent === 'Link' || parent === 'Image' || parent === 'Autolink') return
            const href = externalHref(state.sliceDoc(node.from, node.to))
            if (href) linkMark(node.from, node.to, href, touchesSelection(state, node.from, node.to))
            return
          }
          case 'Image': {
            const marks = node.node.getChildren('LinkMark')
            const active = touchesSelection(state, node.from, node.to)
            // sem alt não há o que mostrar na linha: mantém a sintaxe visível (e apagada)
            if (marks.length >= 2 && marks[1].from > marks[0].to) {
              out.push(markDeco('cm-md-image-alt').range(marks[0].to, marks[1].from))
              marker(marks[0].from, marks[0].to, active)
              marker(marks[1].from, node.to, active)
            } else {
              out.push(markerMark.range(node.from, node.to))
            }
            return false
          }
          case 'Blockquote': {
            eachLine(node.from, node.to, (l) => out.push(lineDeco('cm-md-quote').range(l)), vFrom, vTo)
            return
          }
          case 'QuoteMark': {
            markerSpace(node.from, node.to, touchesSelection(state, node.from, node.to))
            return
          }
          case 'ListMark': {
            const item = node.node.parent
            const bullet = item?.parent?.name === 'BulletList'
            const task = item?.getChild('Task')
            const active = touchesSelection(state, node.from, node.to)
            const taskMarker = task?.getChild('TaskMarker')
            if (taskMarker) {
              // item de tarefa: o checkbox já faz o papel do marcador
              if (active) out.push(markDeco('cm-md-listmark').range(node.from, node.to))
              else hide(node.from, taskMarker.from)
            } else if (bullet && !active) {
              out.push(Decoration.replace({ widget: bulletWidget }).range(node.from, node.to))
            } else {
              out.push(markDeco('cm-md-listmark').range(node.from, node.to))
            }
            return
          }
          case 'TaskMarker': {
            const checked = /[xX]/.test(state.sliceDoc(node.from, node.to))
            out.push(Decoration.replace({ widget: new CheckboxWidget(checked) }).range(node.from, node.to))
            return
          }
          case 'Task': {
            const m = node.node.getChild('TaskMarker')
            if (m && /[xX]/.test(state.sliceDoc(m.from, m.to)) && node.to > m.to) {
              out.push(markDeco('cm-md-task-done').range(m.to, node.to))
            }
            return
          }
          case 'HorizontalRule': {
            out.push(lineDeco('cm-md-hr').range(lineAt(node.from).from))
            marker(node.from, node.to, touchesSelection(state, node.from, node.to))
            return
          }
          case 'FencedCode':
          case 'CodeBlock': {
            const first = lineAt(node.from).from
            const last = lineAt(node.to).from
            const active = touchesSelection(state, node.from, node.to)
            eachLine(
              node.from,
              node.to,
              (l) => {
                let cls = 'cm-md-codeblock'
                if (l === first) cls += ' cm-md-codeblock-first'
                if (l === last) cls += ' cm-md-codeblock-last'
                out.push(lineDeco(cls).range(l))
              },
              vFrom,
              vTo
            )
            if (name === 'FencedCode') {
              for (const m of [...node.node.getChildren('CodeMark'), ...node.node.getChildren('CodeInfo')]) {
                if (active) out.push(markerMark.range(m.from, m.to))
                else {
                  hide(m.from, m.to)
                  if (m.name === 'CodeMark') out.push(lineDeco('cm-md-fence-hidden').range(lineAt(m.from).from))
                }
              }
            }
            return false
          }
          case 'Table': {
            eachLine(node.from, node.to, (l) => out.push(lineDeco('cm-md-table').range(l)), vFrom, vTo)
            return
          }
          case 'TableHeader': {
            out.push(lineDeco('cm-md-table-head').range(lineAt(node.from).from))
            return
          }
          case 'TableDelimiter': {
            if (node.node.parent?.name === 'Table') {
              out.push(lineDeco('cm-md-table-delim').range(lineAt(node.from).from))
            }
            out.push(markerMark.range(node.from, node.to))
            return
          }
        }
      }
    })
  }
  return Decoration.set(out, true)
}

const livePreviewPlugin = ViewPlugin.fromClass(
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
        syntaxTree(u.startState) !== syntaxTree(u.state)
      ) {
        this.decorations = build(u.view)
      }
    }
  },
  { decorations: (v) => v.decorations }
)

// ---------- preview de imagens (decoração de bloco: precisa vir de um StateField) ----------

function buildImages(state: EditorState): DecorationSet {
  const out: Range<Decoration>[] = []
  syntaxTree(state).iterate({
    enter: (node) => {
      if (node.name !== 'Image') return
      const url = node.node.getChild('URL')
      if (!url) return false
      const src = state.sliceDoc(url.from, url.to).replace(/^<|>$/g, '')
      if (!IMAGE_URL.test(src)) return false
      const marks = node.node.getChildren('LinkMark')
      const alt = marks.length >= 2 ? state.sliceDoc(marks[0].to, marks[1].from) : ''
      out.push(
        Decoration.widget({ widget: new ImageWidget(src, alt), block: true, side: 1 }).range(
          state.doc.lineAt(node.to).to
        )
      )
      return false
    }
  })
  return Decoration.set(out, true)
}

const imageField = StateField.define<DecorationSet>({
  create: (state) => buildImages(state),
  update(value, tr) {
    if (tr.docChanged || syntaxTree(tr.startState) !== syntaxTree(tr.state)) return buildImages(tr.state)
    return value
  },
  provide: (f) => EditorView.decorations.from(f)
})

// ---------- clique em links externos ----------

const linkClicks = EditorView.domEventHandlers({
  mousedown(event) {
    if (event.button !== 0 || !(event.target instanceof Element)) return false
    const el = event.target.closest<HTMLElement>('[data-href]')
    if (!el) return false
    const active = el.dataset.active === '1'
    // na linha ativa o clique serve para posicionar o cursor; Cmd/Ctrl+clique abre
    if (active && !(event.metaKey || event.ctrlKey)) return false
    const href = el.dataset.href
    if (!href) return false
    event.preventDefault()
    void window.heft?.openExternal(href)
    return true
  }
})

export function livePreview(): Extension {
  return [livePreviewPlugin, imageField, linkClicks]
}
