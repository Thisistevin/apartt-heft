import { Fragment, useCallback, useEffect, useRef, useState } from 'react'
import { cryptoId } from '@shared/types'
import type { BoardCard, BoardData, BoardList } from '@shared/types'
import { fillColor, fontOption, strokeColor } from '@shared/palette'
import type { ColorKey, FontKey } from '@shared/palette'
import type { Theme } from '../types'
import CardModal from './CardModal'
import { ColorPicker } from './ColorPicker'
import { FontChoices } from './FontChoices'
import { RoughCheck, RoughFrame } from './Rough'
import { renderWikiText } from './wikilinks'

interface BoardProps {
  boardId: string
  board: BoardData
  theme: Theme
  /** fonte efetiva do documento (usada quando o board não define a sua) */
  docFont: FontKey
  linkTargets: string[]
  /** onde desenhar o modal do cartão (fora do Excalidraw, sem escala de zoom) */
  portal: HTMLElement | null
  onBoardChange: (board: BoardData) => void
  onOpenLink: (target: string) => void
}

/** Variáveis CSS de cor de um elemento (lista/cartão): fundo semitransparente + traço. */
function colorVars(level: 'l' | 'c', color: ColorKey | undefined, theme: Theme): React.CSSProperties {
  if (!color) return {}
  // prefixo por nível (lista/cartão): variáveis CSS herdam e a cor da lista não pode vazar para os cartões
  return { [`--h${level}-tint`]: fillColor(color, theme), [`--h${level}-stroke`]: strokeColor(color) }
}

type DragInfo = { type: 'card'; cardId: string; fromListId: string } | { type: 'list'; listId: string }
type DropTarget = { type: 'card'; listId: string; index: number } | { type: 'list'; index: number }

// ---------- operações puras (sempre devolvem um novo BoardData) ----------

function mapList(board: BoardData, listId: string, fn: (l: BoardList) => BoardList): BoardData {
  return { ...board, lists: board.lists.map((l) => (l.id === listId ? fn(l) : l)) }
}

function moveCard(board: BoardData, cardId: string, toListId: string, toIndex: number): BoardData {
  const from = board.lists.find((l) => l.cards.some((c) => c.id === cardId))
  const to = board.lists.find((l) => l.id === toListId)
  if (!from || !to) return board
  const fromIdx = from.cards.findIndex((c) => c.id === cardId)
  const card = from.cards[fromIdx]
  let idx = toIndex
  if (from.id === to.id) {
    if (fromIdx < idx) idx--
    if (idx === fromIdx) return board
  }
  return {
    ...board,
    lists: board.lists.map((l) => {
      let cards = l.cards
      if (l.id === from.id) cards = cards.filter((c) => c.id !== cardId)
      if (l.id === to.id) {
        cards = [...cards]
        cards.splice(idx, 0, card)
      }
      return cards === l.cards ? l : { ...l, cards }
    })
  }
}

function moveList(board: BoardData, listId: string, toIndex: number): BoardData {
  const fromIdx = board.lists.findIndex((l) => l.id === listId)
  if (fromIdx < 0) return board
  let idx = toIndex
  if (fromIdx < idx) idx--
  if (idx === fromIdx) return board
  const lists = [...board.lists]
  const [l] = lists.splice(fromIdx, 1)
  lists.splice(idx, 0, l)
  return { ...board, lists }
}

function sameDrop(a: DropTarget | null, b: DropTarget | null): boolean {
  if (a === b) return true
  if (!a || !b || a.type !== b.type || a.index !== b.index) return false
  return a.type === 'list' || (b.type === 'card' && a.listId === b.listId)
}

function indexAmong(parent: HTMLElement, selector: string, pos: number, axis: 'x' | 'y'): number {
  const els = parent.querySelectorAll<HTMLElement>(`:scope > ${selector}`)
  for (let i = 0; i < els.length; i++) {
    const r = els[i].getBoundingClientRect()
    const mid = axis === 'x' ? r.left + r.width / 2 : r.top + r.height / 2
    if (pos < mid) return i
  }
  return els.length
}

// ---------- componente principal ----------

export default function Board({
  boardId,
  board,
  theme,
  docFont,
  linkTargets,
  portal,
  onBoardChange,
  onOpenLink
}: BoardProps): React.JSX.Element {
  // A fonte de verdade é a store (via prop); o ref permite encadear várias alterações no mesmo tick.
  const boardRef = useRef(board)
  boardRef.current = board

  const commit = useCallback(
    (next: BoardData) => {
      if (next === boardRef.current) return
      boardRef.current = next
      onBoardChange(next)
    },
    [onBoardChange]
  )
  const update = useCallback((fn: (b: BoardData) => BoardData) => commit(fn(boardRef.current)), [commit])

  const [openCardId, setOpenCardId] = useState<string | null>(null)
  const [dragging, setDragging] = useState<DragInfo | null>(null)
  const [drop, setDrop] = useState<DropTarget | null>(null)
  const dragRef = useRef<DragInfo | null>(null)
  const listsRef = useRef<HTMLDivElement>(null)

  const clearDrag = useCallback(() => {
    dragRef.current = null
    setDragging(null)
    setDrop(null)
  }, [])

  useEffect(() => {
    // dragend não chega se o nó de origem foi remontado ao mover entre listas.
    window.addEventListener('dragend', clearDrag)
    window.addEventListener('drop', clearDrag)
    return () => {
      window.removeEventListener('dragend', clearDrag)
      window.removeEventListener('drop', clearDrag)
    }
  }, [clearDrag])

  const startDrag = (info: DragInfo): void => {
    dragRef.current = info
    // adia o estilo visual para não cancelar o início do arrasto
    requestAnimationFrame(() => {
      if (dragRef.current === info) setDragging(info)
    })
  }

  const updateDrop = (t: DropTarget | null): void => setDrop((prev) => (sameDrop(prev, t) ? prev : t))

  // ----- arrastar listas: tratado no contêiner horizontal -----
  const onContainerDragOver = (e: React.DragEvent): void => {
    const d = dragRef.current
    if (d?.type !== 'list' || !listsRef.current) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    const idx = indexAmong(listsRef.current, '.hb-list', e.clientX, 'x')
    const from = board.lists.findIndex((l) => l.id === d.listId)
    updateDrop(idx === from || idx === from + 1 ? null : { type: 'list', index: idx })
  }
  const onContainerDrop = (e: React.DragEvent): void => {
    const d = dragRef.current
    if (d?.type !== 'list' || !listsRef.current) return
    e.preventDefault()
    const idx = indexAmong(listsRef.current, '.hb-list', e.clientX, 'x')
    update((b) => moveList(b, d.listId, idx))
    clearDrag()
  }

  // ----- arrastar cartões: tratado em cada lista -----
  const cardTarget = (listId: string, body: HTMLElement, y: number): DropTarget | null => {
    const d = dragRef.current
    if (d?.type !== 'card') return null
    const idx = indexAmong(body, '.hb-card', y, 'y')
    if (d.fromListId === listId) {
      const list = board.lists.find((l) => l.id === listId)
      const from = list ? list.cards.findIndex((c) => c.id === d.cardId) : -1
      if (idx === from || idx === from + 1) return null
    }
    return { type: 'card', listId, index: idx }
  }
  const onListDragOver = (listId: string, body: HTMLElement | null, e: React.DragEvent): void => {
    if (dragRef.current?.type !== 'card' || !body) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'move'
    updateDrop(cardTarget(listId, body, e.clientY))
  }
  const onListDrop = (listId: string, body: HTMLElement | null, e: React.DragEvent): void => {
    const d = dragRef.current
    if (d?.type !== 'card' || !body) return
    e.preventDefault()
    const idx = indexAmong(body, '.hb-card', e.clientY, 'y')
    update((b) => moveCard(b, d.cardId, listId, idx))
    clearDrag()
  }

  // ----- ações -----
  const addList = (title: string): void =>
    update((b) => ({ ...b, lists: [...b.lists, { id: cryptoId(), title, cards: [] }] }))
  const renameList = (id: string, title: string): void => update((b) => mapList(b, id, (l) => ({ ...l, title })))
  const recolorList = (id: string, color: ColorKey | undefined): void =>
    update((b) => mapList(b, id, (l) => ({ ...l, color })))
  const deleteList = (id: string): void => update((b) => ({ ...b, lists: b.lists.filter((l) => l.id !== id) }))
  const addCard = (listId: string, title: string): void =>
    update((b) => mapList(b, listId, (l) => ({ ...l, cards: [...l.cards, { id: cryptoId(), title }] })))
  const patchCard = (cardId: string, patch: Partial<BoardCard>): void =>
    update((b) => ({
      ...b,
      lists: b.lists.map((l) =>
        l.cards.some((c) => c.id === cardId)
          ? { ...l, cards: l.cards.map((c) => (c.id === cardId ? { ...c, ...patch } : c)) }
          : l
      )
    }))
  const deleteCard = (cardId: string): void =>
    update((b) => ({
      ...b,
      lists: b.lists.map((l) =>
        l.cards.some((c) => c.id === cardId) ? { ...l, cards: l.cards.filter((c) => c.id !== cardId) } : l
      )
    }))

  const openList = board.lists.find((l) => l.cards.some((c) => c.id === openCardId))
  const openCard = openList?.cards.find((c) => c.id === openCardId)
  const boardFont: FontKey = board.font ?? docFont

  return (
    <div
      className="hb-board"
      data-board-id={boardId}
      style={{ fontFamily: fontOption(boardFont).css }}
      // O Excalidraw escuta teclado/soltura no contêiner: o que acontece dentro do board fica dentro dele
      // (senão Delete apagaria o elemento do canvas e soltar um cartão criaria texto no canvas).
      onKeyDown={(e) => e.stopPropagation()}
      onKeyUp={(e) => e.stopPropagation()}
      onDrop={(e) => e.stopPropagation()}
      onPaste={(e) => e.stopPropagation()}
      onCopy={(e) => e.stopPropagation()}
    >
      <RoughFrame seed={`board-${boardId}`} roughness={0.9} strokeWidth={1.8} bowing={0.8} radius={14} />
      <header className="hb-board-head">
        <input
          className="hb-board-title"
          value={board.title ?? ''}
          placeholder="Board sem título"
          aria-label="Título do board"
          spellCheck={false}
          onChange={(e) => update((b) => ({ ...b, title: e.target.value }))}
        />
        <BoardMenu
          font={board.font}
          docFont={docFont}
          onFont={(font) => update((b) => ({ ...b, font }))}
        />
      </header>
      <div className="hb-lists" ref={listsRef} onDragOver={onContainerDragOver} onDrop={onContainerDrop}>
        {board.lists.map((list, li) => (
          <Fragment key={list.id}>
            {drop?.type === 'list' && drop.index === li && <div className="hb-vbar" />}
            <ListColumn
              list={list}
              theme={theme}
              boardFont={boardFont}
              drop={drop?.type === 'card' && drop.listId === list.id ? drop : null}
              dragging={dragging}
              onStartDrag={startDrag}
              onDragOver={onListDragOver}
              onDrop={onListDrop}
              onDragLeaveList={() => updateDrop(null)}
              onRename={(t) => renameList(list.id, t)}
              onColor={(c) => recolorList(list.id, c)}
              onDelete={() => deleteList(list.id)}
              onAddCard={(t) => addCard(list.id, t)}
              onToggleDone={(c) => patchCard(c.id, { done: !c.done })}
              onOpenCard={(c) => setOpenCardId(c.id)}
              onOpenLink={onOpenLink}
            />
          </Fragment>
        ))}
        {drop?.type === 'list' && drop.index === board.lists.length && <div className="hb-vbar" />}
        <NewList onAdd={addList} />
      </div>

      {openCard && openList && (
        <CardModal
          card={openCard}
          listTitle={openList.title}
          boardFont={boardFont}
          portal={portal}
          linkTargets={linkTargets}
          onChange={(patch) => patchCard(openCard.id, patch)}
          onDelete={() => {
            deleteCard(openCard.id)
            setOpenCardId(null)
          }}
          onClose={() => setOpenCardId(null)}
          onOpenLink={onOpenLink}
        />
      )}
    </div>
  )
}

// ---------- lista ----------

interface ListColumnProps {
  list: BoardList
  theme: Theme
  boardFont: FontKey
  drop: Extract<DropTarget, { type: 'card' }> | null
  dragging: DragInfo | null
  onStartDrag: (info: DragInfo) => void
  onDragOver: (listId: string, body: HTMLElement | null, e: React.DragEvent) => void
  onDrop: (listId: string, body: HTMLElement | null, e: React.DragEvent) => void
  onDragLeaveList: () => void
  onRename: (title: string) => void
  onColor: (color: ColorKey | undefined) => void
  onDelete: () => void
  onAddCard: (title: string) => void
  onToggleDone: (card: BoardCard) => void
  onOpenCard: (card: BoardCard) => void
  onOpenLink: (target: string) => void
}

function ListColumn(p: ListColumnProps): React.JSX.Element {
  const { list } = p
  const rootRef = useRef<HTMLElement>(null)
  const bodyRef = useRef<HTMLDivElement>(null)
  const [editing, setEditing] = useState(false)
  const isDraggingList = p.dragging?.type === 'list' && p.dragging.listId === list.id

  return (
    <section
      ref={rootRef}
      className={`hb-list${isDraggingList ? ' is-dragging' : ''}${list.color ? ' is-colored' : ''}`}
      style={colorVars('l', list.color, p.theme)}
      onDragOver={(e) => p.onDragOver(list.id, bodyRef.current, e)}
      onDrop={(e) => p.onDrop(list.id, bodyRef.current, e)}
      onDragLeave={(e) => {
        if (!rootRef.current?.contains(e.relatedTarget as Node | null)) p.onDragLeaveList()
      }}
    >
      <RoughFrame seed={list.id} roughness={1.2} strokeWidth={1.6} bowing={1} radius={12} />
      <header
        className="hb-list-head"
        draggable={!editing}
        onDragStart={(e) => {
          e.dataTransfer.effectAllowed = 'move'
          e.dataTransfer.setData('application/x-heft-list', list.id)
          if (rootRef.current) e.dataTransfer.setDragImage(rootRef.current, 24, 16)
          p.onStartDrag({ type: 'list', listId: list.id })
        }}
      >
        {editing ? (
          <TitleInput
            initial={list.title}
            onCommit={(t) => {
              setEditing(false)
              if (t.trim() && t.trim() !== list.title) p.onRename(t.trim())
            }}
            onCancel={() => setEditing(false)}
          />
        ) : (
          <h3 className="hb-list-title" onDoubleClick={() => setEditing(true)} title="Duplo clique para renomear">
            {list.title || 'Sem título'}
          </h3>
        )}
        <span className="hb-count" title={`${list.cards.length} cartões`}>
          {list.cards.length}
        </span>
        <ListMenu
          cardCount={list.cards.length}
          color={list.color}
          onColor={p.onColor}
          onRename={() => setEditing(true)}
          onDelete={p.onDelete}
        />
      </header>

      <div className="hb-list-body" ref={bodyRef}>
        {list.cards.map((card, ci) => (
          <Fragment key={card.id}>
            {p.drop?.index === ci && <div className="hb-hbar" />}
            <CardView
              card={card}
              theme={p.theme}
              boardFont={p.boardFont}
              isDragging={p.dragging?.type === 'card' && p.dragging.cardId === card.id}
              onStartDrag={() => p.onStartDrag({ type: 'card', cardId: card.id, fromListId: list.id })}
              onToggleDone={() => p.onToggleDone(card)}
              onOpen={() => p.onOpenCard(card)}
              onOpenLink={p.onOpenLink}
            />
          </Fragment>
        ))}
        {p.drop?.index === list.cards.length && <div className="hb-hbar" />}
      </div>

      <AddCard onAdd={p.onAddCard} />
    </section>
  )
}

// ---------- cartão ----------

interface CardViewProps {
  card: BoardCard
  theme: Theme
  boardFont: FontKey
  isDragging: boolean
  onStartDrag: () => void
  onToggleDone: () => void
  onOpen: () => void
  onOpenLink: (target: string) => void
}

function CardView({
  card,
  theme,
  boardFont,
  isDragging,
  onStartDrag,
  onToggleDone,
  onOpen,
  onOpenLink
}: CardViewProps): React.JSX.Element {
  return (
    <article
      className={`hb-card${card.done ? ' is-done' : ''}${isDragging ? ' is-dragging' : ''}${card.color ? ' is-colored' : ''}`}
      style={{ ...colorVars('c', card.color, theme), fontFamily: fontOption(card.font ?? boardFont).css }}
      draggable
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && e.target === e.currentTarget) onOpen()
      }}
      onDragStart={(e) => {
        e.stopPropagation()
        e.dataTransfer.effectAllowed = 'move'
        e.dataTransfer.setData('application/x-heft-card', card.id)
        onStartDrag()
      }}
    >
      <RoughFrame seed={card.id} roughness={0.9} strokeWidth={1.3} radius={8} />
      <div className="hb-card-inner">
        <button
          type="button"
          className={`hb-check${card.done ? ' is-done' : ''}`}
          aria-pressed={!!card.done}
          title={card.done ? 'Marcar como não feito' : 'Marcar como feito'}
          onClick={(e) => {
            e.stopPropagation()
            onToggleDone()
          }}
        >
          <RoughCheck seed={card.id} checked={!!card.done} />
        </button>
        <div className="hb-card-body">
          {card.labels && card.labels.length > 0 && (
            <div className="hb-card-labels">
              {card.labels.map((c) => (
                <span key={c} className="hb-label" style={{ background: c }} />
              ))}
            </div>
          )}
          <div className="hb-card-title">{card.title ? renderWikiText(card.title, onOpenLink) : <em>Sem título</em>}</div>
          {card.description && (
            <div className="hb-card-desc" title="Tem descrição">
              <span className="hb-desc-icon" aria-label="Tem descrição">
                ≡
              </span>
              <span className="hb-card-desc-text">{renderWikiText(card.description, onOpenLink)}</span>
            </div>
          )}
        </div>
      </div>
    </article>
  )
}

// ---------- peças pequenas ----------

function TitleInput({
  initial,
  onCommit,
  onCancel
}: {
  initial: string
  onCommit: (v: string) => void
  onCancel: () => void
}): React.JSX.Element {
  const [value, setValue] = useState(initial)
  const done = useRef(false)
  const finish = (ok: boolean): void => {
    if (done.current) return
    done.current = true
    if (ok) onCommit(value)
    else onCancel()
  }
  return (
    <input
      className="hb-title-input"
      autoFocus
      value={value}
      onFocus={(e) => e.currentTarget.select()}
      onChange={(e) => setValue(e.target.value)}
      onBlur={() => finish(true)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') finish(true)
        else if (e.key === 'Escape') finish(false)
      }}
    />
  )
}

function usePopover(): {
  open: boolean
  setOpen: (v: boolean) => void
  ref: React.RefObject<HTMLDivElement | null>
} {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent): void => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])
  return { open, setOpen, ref }
}

function ListMenu({
  cardCount,
  color,
  onColor,
  onRename,
  onDelete
}: {
  cardCount: number
  color: ColorKey | undefined
  onColor: (color: ColorKey | undefined) => void
  onRename: () => void
  onDelete: () => void
}): React.JSX.Element {
  const { open, setOpen, ref } = usePopover()
  const [confirm, setConfirm] = useState(false)

  return (
    <div className="hb-menu" ref={ref}>
      <button
        type="button"
        className="hb-icon-btn"
        aria-label="Menu da lista"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => {
          setOpen(!open)
          setConfirm(false)
        }}
      >
        ⋯
      </button>
      {open && (
        <div className="hb-menu-pop" role="menu">
          {confirm ? (
            <div className="hb-menu-confirm">
              <p>
                Excluir a lista{cardCount > 0 ? ` e seus ${cardCount} cartão${cardCount > 1 ? 's' : ''}` : ''}?
              </p>
              <div className="hb-row">
                <button
                  type="button"
                  className="hb-btn hb-btn-danger"
                  onClick={() => {
                    setOpen(false)
                    setConfirm(false)
                    onDelete()
                  }}
                >
                  Excluir
                </button>
                <button type="button" className="hb-btn" onClick={() => setConfirm(false)}>
                  Cancelar
                </button>
              </div>
            </div>
          ) : (
            <>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false)
                  onRename()
                }}
              >
                Renomear
              </button>
              <div className="hb-menu-section">
                <span className="hb-menu-label">Cor da lista</span>
                <ColorPicker value={color} onChange={onColor} label="Cor da lista" />
              </div>
              <button type="button" role="menuitem" className="is-danger" onClick={() => setConfirm(true)}>
                Excluir lista…
              </button>
            </>
          )}
        </div>
      )}
    </div>
  )
}

function BoardMenu({
  font,
  docFont,
  onFont
}: {
  font: FontKey | undefined
  docFont: FontKey
  onFont: (font: FontKey | undefined) => void
}): React.JSX.Element {
  const { open, setOpen, ref } = usePopover()
  return (
    <div className="hb-menu" ref={ref}>
      <button
        type="button"
        className="hb-icon-btn"
        aria-label="Menu do board"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        ⋯
      </button>
      {open && (
        <div className="hb-menu-pop" role="menu">
          <div className="hb-menu-section">
            <span className="hb-menu-label">Fonte do board</span>
            <FontChoices value={font} docFont={docFont} onChange={onFont} defaultLabel="Padrão do documento" />
          </div>
        </div>
      )}
    </div>
  )
}

function AddCard({ onAdd }: { onAdd: (title: string) => void }): React.JSX.Element {
  const [adding, setAdding] = useState(false)
  const [text, setText] = useState('')
  const ref = useRef<HTMLTextAreaElement>(null)

  const submit = (keepOpen: boolean): void => {
    const t = text.trim()
    if (t) onAdd(t)
    setText('')
    if (!keepOpen) setAdding(false)
    else ref.current?.focus()
  }

  if (!adding) {
    return (
      <button type="button" className="hb-add" onClick={() => setAdding(true)}>
        + Adicionar cartão
      </button>
    )
  }
  return (
    <div className="hb-add-form">
      <textarea
        ref={ref}
        autoFocus
        rows={2}
        value={text}
        placeholder="Título do cartão…"
        onChange={(e) => setText(e.target.value)}
        onBlur={() => submit(false)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault()
            submit(true)
          } else if (e.key === 'Escape') {
            setText('')
            setAdding(false)
          }
        }}
      />
      <div className="hb-row">
        <button type="button" className="hb-btn hb-btn-primary" onMouseDown={(e) => e.preventDefault()} onClick={() => submit(true)}>
          Adicionar
        </button>
        <button
          type="button"
          className="hb-btn"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            setText('')
            setAdding(false)
          }}
        >
          Cancelar
        </button>
      </div>
    </div>
  )
}

function NewList({ onAdd }: { onAdd: (title: string) => void }): React.JSX.Element {
  const [adding, setAdding] = useState(false)
  const [text, setText] = useState('')
  const finish = (ok: boolean): void => {
    const t = text.trim()
    if (ok && t) onAdd(t)
    setText('')
    setAdding(false)
  }
  return (
    <div className="hb-newlist">
      {adding ? (
        <div className="hb-newlist-form">
          <input
            autoFocus
            value={text}
            placeholder="Título da lista…"
            onChange={(e) => setText(e.target.value)}
            onBlur={() => finish(true)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') finish(true)
              else if (e.key === 'Escape') finish(false)
            }}
          />
        </div>
      ) : (
        <button type="button" className="hb-add hb-add-list" onClick={() => setAdding(true)}>
          + Nova lista
        </button>
      )}
    </div>
  )
}
