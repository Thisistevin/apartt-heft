import assert from 'node:assert/strict'
import { test } from 'node:test'
import { moveCard, patchCard } from './boardOps'
import type { BoardData } from '../../shared/types'

const board: BoardData = {
  title: 'B',
  lists: [
    { id: 'a', title: 'A', cards: [{ id: '1', title: 'um' }, { id: '2', title: 'dois' }] },
    { id: 'b', title: 'B', cards: [{ id: '3', title: 'três' }] }
  ]
}
const ids = (b: BoardData): string[] => b.lists.map((l) => l.cards.map((c) => c.id).join(''))

test('mover para outra lista e para outra posição', () => {
  assert.deepEqual(ids(moveCard(board, '1', 'b', 1)), ['2', '31'])
  assert.deepEqual(ids(moveCard(board, '1', 'a', 1)), ['21', '3'])
  assert.equal(moveCard(board, '1', 'a', 0), board)
  assert.equal(moveCard(board, '1', 'z', 0), board)
})

test('editar um cartão não mexe nos outros', () => {
  const next = patchCard(board, '2', { done: true })
  assert.equal(next.lists[0].cards[1].done, true)
  assert.equal(next.lists[1], board.lists[1])
})
