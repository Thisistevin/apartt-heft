import assert from 'node:assert/strict'
import { test } from 'node:test'
import { cleanDeviceName, commitMessage, conflictCopyPath, decide, deviceFromMessage, sameContent } from '@shared/sync'

test('decisão de três vias para alteração, criação, exclusão e convergência', () => {
  assert.equal(decide('a', 'a', 'a'), 'same')
  assert.equal(decide(null, null, null), 'same')
  assert.equal(decide('a', 'a', null), 'pull')
  assert.equal(decide(null, null, 'b'), 'pull')
  assert.equal(decide('a', null, 'a'), 'push')
  assert.equal(decide(null, 'b', null), 'push')
  assert.equal(decide('a', 'b', 'b'), 'converged')
  assert.equal(decide('a', null, null), 'converged')
  assert.equal(decide('a', 'b', null), 'conflict')
  assert.equal(decide('a', null, 'b'), 'conflict')
})

test('conteúdo equivalente ignora apenas updatedAt em documentos Heft válidos', () => {
  assert.ok(sameContent('a.md', 'texto', 'texto'))
  assert.ok(!sameContent('a.md', '{}', '{"updatedAt":1}'))
  assert.ok(sameContent('a.heft.json', '{"x":3}', '{"x":3,"updatedAt":1}'))
  assert.ok(!sameContent('a.heft.json', '{"x":3}', '{"x":4}'))
  assert.ok(!sameContent('a.heft.json', '{', '}'))
})

test('nome do aparelho, mensagem de commit e caminho de cópia', () => {
  assert.equal(cleanDeviceName(' \n\u200F Mac\t do  Heft ', 'Heft'), 'Mac do Heft')
  assert.equal(cleanDeviceName('\n', 'Heft'), 'Heft')
  assert.equal([...cleanDeviceName('🚀'.repeat(45), 'Heft')].length, 40)
  const at = new Date(2026, 11, 30, 14, 32)
  const message = commitMessage({ id: 'aparelho-1', name: 'Mac' }, at)
  assert.ok(message.includes(at.toISOString()))
  assert.ok(message.includes('Heft-Device-Id: aparelho-1'))
  assert.equal(deviceFromMessage(message), 'Mac')
  assert.equal(deviceFromMessage('sem metadados'), undefined)
  assert.equal(conflictCopyPath('pasta/Cena.heft.json', 'Mac/Heft', at, (path) =>
    path === 'pasta/Cena (Mac-Heft, 30-12 14h32).heft.json'), 'pasta/Cena (Mac-Heft, 30-12 14h32, 2).heft.json')
})
