import assert from 'node:assert/strict'
import { test } from 'node:test'
import { availableModes, initialMode, patchDoc, readDoc } from './doc'

const PATH = 'Roteiro.heft.json'
const raw = JSON.stringify({
  type: 'apartt-heft',
  version: 2,
  id: 'a',
  mode: 'visual',
  markdown: 'oi',
  canvas: { elements: [{ id: 'e', type: 'rectangle' }], appState: { scrollX: 10, zoom: { value: 2 } }, files: {} },
  boards: {},
  campoNovo: { guardar: true },
  createdAt: 'c',
  updatedAt: 'u'
})

test('alterar o texto preserva todo o resto, inclusive campos desconhecidos', () => {
  const before = JSON.parse(raw)
  const after = JSON.parse(patchDoc(PATH, raw, { markdown: 'novo' }))
  assert.equal(after.markdown, 'novo')
  assert.deepEqual({ ...after, markdown: 'oi', updatedAt: 'u' }, before)
})

test('alterar elementos não toca em zoom nem posição', () => {
  const after = JSON.parse(patchDoc(PATH, raw, { elements: [] }))
  assert.deepEqual(after.canvas.appState, { scrollX: 10, zoom: { value: 2 } })
})

test('JSON corrompido nunca vira documento vazio', () => {
  for (const bad of ['{"markdown": "x"', '<<<<<<< HEAD', '[1]']) {
    assert.ok(readDoc(PATH, bad).error)
    assert.throws(() => patchDoc(PATH, bad, { markdown: 'x' }))
  }
  assert.ok(readDoc(PATH, '').doc)
})

test('.md é gravado como texto puro', () => {
  assert.equal(patchDoc('a.md', '# oi', { markdown: '# tchau' }), '# tchau')
  assert.deepEqual(availableModes('a.md', readDoc('a.md', '# oi').doc!), ['text'])
})

test('Board só aparece quando há board, e o modo salvo no aparelho vence', () => {
  const doc = readDoc(PATH, raw).doc!
  assert.deepEqual(availableModes(PATH, doc), ['canvas', 'text'])
  assert.equal(initialMode(PATH, doc, 'board'), 'canvas')
  assert.equal(initialMode(PATH, doc, 'text'), 'text')
  const boards = readDoc(PATH, patchDoc(PATH, '', { boards: { b: { lists: [] } } })).doc!
  assert.equal(initialMode(PATH, boards), 'board')
})
