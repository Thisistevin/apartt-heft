import type { KeyboardEvent, MouseEvent, ReactNode } from 'react'

/** `[[Alvo]]`, `[[Alvo#secao]]`, `[[Alvo|apelido]]`. */
const WIKILINK_SOURCE = String.raw`\[\[([^\[\]|#]+)(?:#[^\[\]|]*)?(?:\|([^\[\]]*))?\]\]`

/** Renderiza texto trocando `[[wikilinks]]` por spans clicáveis. */
export function renderWikiText(text: string, onOpen: (target: string) => void): ReactNode[] {
  const re = new RegExp(WIKILINK_SOURCE, 'g')
  const out: ReactNode[] = []
  let last = 0
  let key = 0
  let m: RegExpExecArray | null
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index))
    const target = m[1].trim()
    const label = (m[2] ?? m[1]).trim() || target
    const open = (e: MouseEvent | KeyboardEvent): void => {
      e.preventDefault()
      e.stopPropagation()
      onOpen(target)
    }
    out.push(
      <span
        key={key++}
        className="hb-wikilink"
        role="link"
        tabIndex={0}
        title={`Abrir "${target}"`}
        onClick={open}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') open(e)
        }}
      >
        {label}
      </span>
    )
    last = m.index + m[0].length
  }
  if (last < text.length) out.push(text.slice(last))
  return out
}

/** Link de elemento do canvas -> alvo do wikilink (`[[Nome]]` ou `heft://Nome`), ou null. */
export function parseCanvasLink(link: string | null | undefined): string | null {
  if (!link) return null
  const s = link.trim()
  const wiki = /^\[\[([^\[\]|#]+)(?:#[^\[\]|]*)?(?:\|[^\[\]]*)?\]\]$/.exec(s)
  if (wiki) return wiki[1].trim()
  const heft = /^heft:\/\/(.+)$/i.exec(s)
  if (heft) {
    const raw = heft[1].replace(/\/+$/, '')
    try {
      return decodeURIComponent(raw).trim() || null
    } catch {
      return raw.trim() || null
    }
  }
  return null
}
