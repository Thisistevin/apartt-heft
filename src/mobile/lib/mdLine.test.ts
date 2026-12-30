import assert from 'node:assert/strict'
import { test } from 'node:test'
import { toggleLinePrefix, type LineKind } from './mdLine'

const run = (line: string, kind: LineKind): string => {
  const c = toggleLinePrefix(line, kind)
  return line.slice(0, c.from) + c.insert + line.slice(c.to)
}

test('título cicla e não perde a cor do bloco', () => {
  assert.equal(run('oi <!-- color:blue -->', 'heading'), '# oi <!-- color:blue -->')
  assert.equal(run('## oi', 'heading'), '### oi')
  assert.equal(run('### oi', 'heading'), 'oi')
})

test('lista e tarefa alternam entre si sem duplicar marcador', () => {
  assert.equal(run('oi', 'list'), '- oi')
  assert.equal(run('- oi', 'list'), 'oi')
  assert.equal(run('- oi', 'task'), '- [ ] oi')
  assert.equal(run('- [x] oi', 'task'), 'oi')
  assert.equal(run('  - [ ] oi', 'list'), '  - oi')
  assert.equal(run('> texto', 'list'), '> - texto')
})
