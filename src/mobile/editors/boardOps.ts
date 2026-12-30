// Alterações de board. Sempre devolvem um novo BoardData, preservando campos desconhecidos.
import { cryptoId, type BoardCard, type BoardData, type BoardList } from '../../shared/types'

function mapList(board: BoardData, listId: string, fn: (l: BoardList) => BoardList): BoardData {
  return { ...board, lists: board.lists.map((l) => (l.id === listId ? fn(l) : l)) }
}

export function findCard(board: BoardData, cardId: string): { list: BoardList; card: BoardCard; index: number } | null {
  for (const list of board.lists) {
    const index = list.cards.findIndex((c) => c.id === cardId)
    if (index >= 0) return { list, card: list.cards[index], index }
  }
  return null
}

export function addCard(board: BoardData, listId: string, title: string, id = cryptoId()): BoardData {
  return mapList(board, listId, (l) => ({ ...l, cards: [...l.cards, { id, title }] }))
}

export function patchCard(board: BoardData, cardId: string, patch: Partial<BoardCard>): BoardData {
  const found = findCard(board, cardId)
  if (!found) return board
  return mapList(board, found.list.id, (l) => ({
    ...l,
    cards: l.cards.map((c) => (c.id === cardId ? { ...c, ...patch } : c))
  }))
}

export function deleteCard(board: BoardData, cardId: string): BoardData {
  const found = findCard(board, cardId)
  if (!found) return board
  return mapList(board, found.list.id, (l) => ({ ...l, cards: l.cards.filter((c) => c.id !== cardId) }))
}

/** `index` é a posição que o cartão terá na lista de destino (0 = topo). */
export function moveCard(board: BoardData, cardId: string, toListId: string, index: number): BoardData {
  const found = findCard(board, cardId)
  if (!found || !board.lists.some((l) => l.id === toListId)) return board
  if (found.list.id === toListId && found.index === index) return board
  return mapList(deleteCard(board, cardId), toListId, (l) => {
    const cards = [...l.cards]
    cards.splice(index, 0, found.card)
    return { ...l, cards }
  })
}

export function renameList(board: BoardData, listId: string, title: string): BoardData {
  return mapList(board, listId, (l) => ({ ...l, title }))
}

export function addList(board: BoardData, title: string, id = cryptoId()): BoardData {
  return { ...board, lists: [...board.lists, { id, title, cards: [] }] }
}
