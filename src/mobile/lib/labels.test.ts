import assert from 'node:assert/strict'
import { test } from 'node:test'
import { conflictChoices, syncLabel } from './labels'

test('estado do sync em palavras', () => {
  const base = { phase: 'idle' as const, pending: 0, conflicts: [] }
  assert.equal(syncLabel(base).text, 'Sincronizado')
  assert.equal(syncLabel({ ...base, pending: 3 }).text, '3 alterações só neste iPhone')
  assert.equal(syncLabel({ ...base, phase: 'syncing', pending: 1 }).text, 'Enviando…')
  assert.equal(syncLabel({ ...base, phase: 'offline' }).text, 'Offline')
  assert.equal(syncLabel({ ...base, conflicts: [{ path: 'a', remoteSha: 'x', localDeleted: false }] }).text, '1 conflito')
})

test('a opção destacada nunca perde conteúdo', () => {
  const c = { path: 'a', localDeleted: false, remoteSha: 'x' }
  assert.equal(conflictChoices(c)[0].choice, 'both')
  assert.equal(conflictChoices({ ...c, localDeleted: true })[0].choice, 'theirs')
  assert.equal(conflictChoices({ ...c, remoteSha: null })[0].choice, 'mine')
})
