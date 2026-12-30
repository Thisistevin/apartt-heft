import { useEffect, useRef, useState } from 'react'
import { fillColor, fontOption, strokeColor, type FontKey } from '@shared/palette'
import type { BoardCard, BoardData, BoardList, HeftDocument } from '@shared/types'
import { RoughCheck, RoughFrame } from '@renderer/editors/visual/Rough'
import { renderWikiText } from '@renderer/editors/visual/wikilinks'
import type { Theme } from '@renderer/editors/types'
import { IconPlus } from '@renderer/components/Icons'
import Sheet from '../ui/Sheet'
import { IconMore } from '../ui/Icons'
import { boardIds, type DocPatch } from '../lib/doc'
import type { FileSession } from '../lib/session'
import { addCard, addList, findCard, patchCard, renameList } from './boardOps'
import CardSheet from './CardSheet'

interface Props {
  session: FileSession
  doc: HeftDocument
  getDoc: () => HeftDocument | null
  apply: (patch: DocPatch) => void
  selected: string | undefined
  onSelect: (id: string) => void
  theme: Theme
  font: FontKey
  onOpenLink: (target: string) => void
}

function tint(card: BoardCard | BoardList, theme: Theme): React.CSSProperties {
  if (!card.color) return {}
  return { '--hm-tint': fillColor(card.color, theme), '--hm-stroke': strokeColor(card.color) } as React.CSSProperties
}

export default function BoardPane({ session, doc, getDoc, apply, selected, onSelect, theme, font, onOpenLink }: Props): React.JSX.Element {
  const ids = boardIds(doc)
  const id = selected && ids.includes(selected) ? selected : ids[0]
  const board = id ? doc.boards[id] : undefined
  const pager = useRef<HTMLDivElement>(null)
  const [page, setPage] = useState(0)
  const [open, setOpen] = useState<string | null>(null)
  const [naming, setNaming] = useState<{ listId?: string; title: string } | null>(null)

  // outro board: volta para a primeira lista
  useEffect(() => {
    pager.current?.scrollTo({ left: 0 })
    setPage(0)
  }, [id])

  if (!board || !id) return <p className="hm-center">Este board não existe mais.</p>

  /** aplica sobre a versão atual do board, não sobre a que foi desenhada */
  const change = (fn: (b: BoardData) => BoardData): void => {
    const boards = getDoc()?.boards
    if (!boards?.[id]) return
    const next = fn(boards[id])
    if (next !== boards[id]) apply({ boards: { ...boards, [id]: next } })
  }

  const goTo = (index: number): void => {
    const el = pager.current
    if (!el) return
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    el.scrollTo({ left: index * el.clientWidth, behavior: still ? 'auto' : 'smooth' })
    setPage(index)
  }

  const boardFont = board.font ?? font
  const found = open ? findCard(board, open) : null

  return (
    <div className="hm-board" style={{ fontFamily: fontOption(boardFont).css }}>
      <div className="hm-board-head">
        {ids.length > 1 ? (
          <select className="hm-input" aria-label="Board" value={id} onChange={(e) => onSelect(e.target.value)}>
            {ids.map((b, i) => (
              <option key={b} value={b}>
                {doc.boards[b].title || `Board ${i + 1}`}
              </option>
            ))}
          </select>
        ) : (
          <h2>{board.title || 'Board'}</h2>
        )}
      </div>
      <nav className="hm-lists-nav" aria-label="Listas">
        {board.lists.map((l, i) => (
          <button key={l.id} type="button" aria-current={page === i} style={tint(l, theme)} onClick={() => goTo(i)}>
            {l.title || 'Sem título'} <small>{l.cards.length}</small>
          </button>
        ))}
        <button type="button" aria-current={page === board.lists.length} aria-label="Nova lista" onClick={() => goTo(board.lists.length)}>
          <IconPlus />
        </button>
      </nav>
      <div
        className="hm-pager"
        ref={pager}
        onScroll={(e) => {
          const el = e.currentTarget
          if (el.clientWidth) setPage(Math.round(el.scrollLeft / el.clientWidth))
        }}
      >
        {board.lists.map((list) => (
          <section key={list.id} className="hm-page-list" aria-label={list.title}>
            <div className="hm-list-box" style={tint(list, theme)}>
              <RoughFrame seed={list.id} roughness={1.2} strokeWidth={1.6} radius={14} />
              <header>
                <h3>{list.title || 'Sem título'}</h3>
                <button
                  type="button"
                  className="hm-icon"
                  aria-label={`Renomear a lista ${list.title}`}
                  onClick={() => setNaming({ listId: list.id, title: list.title })}
                >
                  <IconMore />
                </button>
              </header>
              <div className="hm-cards">
                {list.cards.map((card) => (
                  <article
                    key={card.id}
                    className={`hm-card${card.done ? ' done' : ''}`}
                    style={{ ...tint(card, theme), fontFamily: fontOption(card.font ?? boardFont).css }}
                  >
                    <RoughFrame seed={card.id} roughness={0.9} strokeWidth={1.3} radius={10} />
                    <button
                      type="button"
                      className="hm-check"
                      aria-pressed={!!card.done}
                      aria-label={card.done ? 'Marcar como não feito' : 'Marcar como feito'}
                      onClick={() => change((b) => patchCard(b, card.id, { done: !card.done }))}
                    >
                      <RoughCheck seed={card.id} checked={!!card.done} />
                    </button>
                    <div
                      className="hm-card-body"
                      role="button"
                      tabIndex={0}
                      onClick={() => setOpen(card.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') setOpen(card.id)
                      }}
                    >
                      {!!card.labels?.length && (
                        <span className="hm-labels">
                          {card.labels.map((c) => (
                            <i key={c} style={{ background: c }} />
                          ))}
                        </span>
                      )}
                      <span className="hm-card-title">
                        {card.title ? renderWikiText(card.title, onOpenLink) : 'Sem título'}
                      </span>
                      {card.description && <span className="hm-card-desc">{renderWikiText(card.description, onOpenLink)}</span>}
                    </div>
                  </article>
                ))}
                {!list.cards.length && <p className="hm-muted">Nenhum cartão aqui.</p>}
              </div>
              <NewCard session={session} onAdd={(title) => change((b) => addCard(b, list.id, title))} />
            </div>
          </section>
        ))}
        <section className="hm-page-list" aria-label="Nova lista">
          <button type="button" className="hm-btn hm-new-list" onClick={() => setNaming({ title: '' })}>
            ＋ Nova lista
          </button>
        </section>
      </div>

      {found && (
        <CardSheet
          key={found.card.id}
          board={board}
          cardId={found.card.id}
          change={change}
          onOpenLink={(target) => {
            setOpen(null)
            onOpenLink(target)
          }}
          onClose={() => setOpen(null)}
        />
      )}
      {naming && (
        <Sheet title={naming.listId ? 'Renomear lista' : 'Nova lista'} onClose={() => setNaming(null)}>
          <form
            className="hm-form"
            onSubmit={(e) => {
              e.preventDefault()
              const title = naming.title.trim()
              if (!title) return
              const listId = naming.listId
              change((b) => (listId ? renameList(b, listId, title) : addList(b, title)))
              setNaming(null)
            }}
          >
            <input
              className="hm-input"
              autoFocus
              aria-label="Nome da lista"
              enterKeyHint="done"
              value={naming.title}
              onChange={(e) => setNaming({ ...naming, title: e.target.value })}
            />
            <button type="submit" className="hm-btn primary" disabled={!naming.title.trim()}>
              {naming.listId ? 'Renomear' : 'Adicionar lista'}
            </button>
          </form>
        </Sheet>
      )}
    </div>
  )
}

function NewCard({ session, onAdd }: { session: FileSession; onAdd: (title: string) => void }): React.JSX.Element {
  const [text, setText] = useState('')
  const commit = (): void => {
    if (text.trim()) onAdd(text.trim())
    setText('')
  }
  const commitRef = useRef(commit)
  commitRef.current = commit

  // esconder o app ou voltar com o gesto do iOS não passa pelo `blur`
  useEffect(() => {
    const onHide = (): void => {
      if (document.visibilityState !== 'hidden') return
      commitRef.current()
      void session.flush()
    }
    document.addEventListener('visibilitychange', onHide)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      commitRef.current()
    }
  }, [session])

  return (
    <form
      className="hm-new-card"
      onSubmit={(e) => {
        e.preventDefault()
        commit()
      }}
    >
      <input
        className="hm-input"
        aria-label="Novo cartão"
        placeholder="Adicionar cartão…"
        enterKeyHint="done"
        value={text}
        onChange={(e) => setText(e.target.value)}
        // o que foi digitado vira cartão mesmo se o teclado for fechado
        onBlur={commit}
      />
      <button type="submit" className="hm-icon" aria-label="Adicionar cartão" onMouseDown={(e) => e.preventDefault()}>
        <IconPlus />
      </button>
    </form>
  )
}
