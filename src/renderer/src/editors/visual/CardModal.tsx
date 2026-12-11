import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { BoardCard } from '@shared/types'
import { extractWikilinks } from '@shared/types'
import { fontOption } from '@shared/palette'
import type { FontKey } from '@shared/palette'
import { ColorPicker } from './ColorPicker'
import { FontChoices } from './FontChoices'
import { LABEL_COLORS, labelName } from './labels'
import { RoughCheck, RoughFrame } from './Rough'

interface Props {
  card: BoardCard
  listTitle: string
  /** fonte herdada pelo cartão (a do board) */
  boardFont: FontKey
  /** onde desenhar o modal; sem ele, desenha no lugar */
  portal?: HTMLElement | null
  linkTargets: string[]
  onChange: (patch: Partial<BoardCard>) => void
  onDelete: () => void
  onClose: () => void
  onOpenLink: (target: string) => void
}

/** Trecho `[[abc` imediatamente antes do cursor (sem fechar). */
const OPEN_LINK_RE = /\[\[([^\[\]\n]*)$/

export default function CardModal({
  card,
  listTitle,
  boardFont,
  portal,
  linkTargets,
  onChange,
  onDelete,
  onClose,
  onOpenLink
}: Props): React.JSX.Element {
  const descRef = useRef<HTMLTextAreaElement>(null)
  const titleRef = useRef<HTMLInputElement>(null)
  const [query, setQuery] = useState<string | null>(null)
  const [active, setActive] = useState(0)
  const [confirmDelete, setConfirmDelete] = useState(false)

  useEffect(() => {
    titleRef.current?.focus()
    if (!card.title) titleRef.current?.select()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const suggestions = useMemo(() => {
    if (query === null) return []
    const q = query.toLowerCase()
    const all = Array.from(new Set(linkTargets))
    const starts = all.filter((t) => t.toLowerCase().startsWith(q))
    const contains = all.filter((t) => !t.toLowerCase().startsWith(q) && t.toLowerCase().includes(q))
    return [...starts, ...contains].slice(0, 6)
  }, [query, linkTargets])

  const links = useMemo(
    () => Array.from(new Set([...extractWikilinks(card.title), ...extractWikilinks(card.description ?? '')])),
    [card.title, card.description]
  )

  const refreshQuery = (): void => {
    const ta = descRef.current
    if (!ta) return
    const m = OPEN_LINK_RE.exec(ta.value.slice(0, ta.selectionStart))
    setQuery(m ? m[1] : null)
    setActive(0)
  }

  const pick = (target: string): void => {
    const ta = descRef.current
    if (!ta) return
    const caret = ta.selectionStart
    const before = ta.value.slice(0, caret)
    const after = ta.value.slice(caret)
    const m = OPEN_LINK_RE.exec(before)
    if (!m) return
    const start = caret - m[1].length
    const tail = after.startsWith(']]') ? '' : ']]'
    const next = ta.value.slice(0, start) + target + tail + after
    const pos = start + target.length + 2
    onChange({ description: next })
    setQuery(null)
    requestAnimationFrame(() => {
      ta.focus()
      ta.setSelectionRange(pos, pos)
    })
  }

  const toggleLabel = (color: string): void => {
    const cur = card.labels ?? []
    const has = cur.some((c) => c.toLowerCase() === color.toLowerCase())
    const next = has ? cur.filter((c) => c.toLowerCase() !== color.toLowerCase()) : [...cur, color]
    onChange({ labels: next.length ? next : undefined })
  }

  const modal = (
    <div
      className="hb-overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation()
          if (query !== null) setQuery(null)
          else onClose()
        }
      }}
    >
      <div
        className="hb-modal"
        role="dialog"
        aria-modal="true"
        aria-label="Editar cartão"
        style={{ fontFamily: fontOption(card.font ?? boardFont).css }}
      >
        <RoughFrame seed={`modal-${card.id}`} roughness={1.1} strokeWidth={1.7} radius={12} />
        <div className="hb-modal-inner">
          <div className="hb-modal-head">
            <span className="hb-modal-in">na lista “{listTitle}”</span>
            <button type="button" className="hb-icon-btn" onClick={onClose} aria-label="Fechar" title="Fechar (Esc)">
              ×
            </button>
          </div>

          <div className="hb-modal-titlerow">
            <button
              type="button"
              className={`hb-check${card.done ? ' is-done' : ''}`}
              onClick={() => onChange({ done: !card.done })}
              aria-pressed={!!card.done}
              title={card.done ? 'Marcar como não feito' : 'Marcar como feito'}
            >
              <RoughCheck seed={card.id} checked={!!card.done} />
            </button>
            <input
              ref={titleRef}
              className="hb-modal-title"
              value={card.title}
              placeholder="Título do cartão"
              onChange={(e) => onChange({ title: e.target.value })}
            />
          </div>

          <label className="hb-field-label" htmlFor="hb-desc">
            Descrição
          </label>
          <div className="hb-desc-wrap">
            <textarea
              id="hb-desc"
              ref={descRef}
              className="hb-modal-desc"
              rows={7}
              value={card.description ?? ''}
              placeholder="Detalhes… use [[Nome]] para ligar a outro sketch"
              onChange={(e) => {
                onChange({ description: e.target.value || undefined })
                requestAnimationFrame(refreshQuery)
              }}
              onClick={refreshQuery}
              onKeyUp={(e) => {
                if (!['ArrowDown', 'ArrowUp', 'Enter', 'Tab', 'Escape'].includes(e.key)) refreshQuery()
              }}
              onBlur={() => setQuery(null)}
              onKeyDown={(e) => {
                if (query === null || suggestions.length === 0) return
                if (e.key === 'ArrowDown') {
                  e.preventDefault()
                  setActive((a) => (a + 1) % suggestions.length)
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault()
                  setActive((a) => (a - 1 + suggestions.length) % suggestions.length)
                } else if (e.key === 'Enter' || e.key === 'Tab') {
                  e.preventDefault()
                  pick(suggestions[active])
                }
              }}
            />
            {query !== null && suggestions.length > 0 && (
              <ul className="hb-suggest" role="listbox" aria-label="Sugestões de links">
                {suggestions.map((s, i) => (
                  <li
                    key={s}
                    role="option"
                    aria-selected={i === active}
                    className={i === active ? 'is-active' : ''}
                    onMouseDown={(e) => {
                      e.preventDefault()
                      pick(s)
                    }}
                    onMouseEnter={() => setActive(i)}
                  >
                    {s}
                  </li>
                ))}
              </ul>
            )}
          </div>

          {links.length > 0 && (
            <div className="hb-modal-links">
              <span className="hb-field-label">Links</span>
              {links.map((l) => (
                <button
                  key={l}
                  type="button"
                  className="hb-chip"
                  onClick={() => {
                    onClose()
                    onOpenLink(l)
                  }}
                >
                  {l}
                </button>
              ))}
            </div>
          )}

          <span className="hb-field-label">Cor do cartão</span>
          <ColorPicker value={card.color} onChange={(color) => onChange({ color })} label="Cor do cartão" />

          <span className="hb-field-label">Fonte do cartão</span>
          <FontChoices
            value={card.font}
            docFont={boardFont}
            onChange={(font) => onChange({ font })}
            defaultLabel="Padrão do board"
          />

          <span className="hb-field-label">Etiquetas</span>
          <div className="hb-labels-pick">
            {LABEL_COLORS.map(({ color, name }) => {
              const on = (card.labels ?? []).some((c) => c.toLowerCase() === color.toLowerCase())
              return (
                <button
                  key={color}
                  type="button"
                  className={`hb-swatch${on ? ' is-on' : ''}`}
                  style={{ background: color }}
                  onClick={() => toggleLabel(color)}
                  aria-pressed={on}
                  title={name}
                  aria-label={name}
                />
              )
            })}
            {(card.labels ?? [])
              .filter((c) => !LABEL_COLORS.some((l) => l.color.toLowerCase() === c.toLowerCase()))
              .map((c) => (
                <button
                  key={c}
                  type="button"
                  className="hb-swatch is-on"
                  style={{ background: c }}
                  onClick={() => toggleLabel(c)}
                  title={`${labelName(c)} (clique para remover)`}
                />
              ))}
          </div>

          <div className="hb-modal-foot">
            {confirmDelete ? (
              <span className="hb-confirm">
                Excluir este cartão?
                <button type="button" className="hb-btn hb-btn-danger" onClick={onDelete}>
                  Excluir
                </button>
                <button type="button" className="hb-btn" onClick={() => setConfirmDelete(false)}>
                  Cancelar
                </button>
              </span>
            ) : (
              <button type="button" className="hb-btn hb-btn-ghost-danger" onClick={() => setConfirmDelete(true)}>
                Excluir cartão
              </button>
            )}
            <button type="button" className="hb-btn hb-btn-primary" onClick={onClose}>
              Pronto
            </button>
          </div>
        </div>
      </div>
    </div>
  )
  return portal ? createPortal(modal, portal) : modal
}
