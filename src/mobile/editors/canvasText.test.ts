import assert from 'node:assert/strict'
import { test } from 'node:test'
import { addText, editText, hitTest, type CanvasEl, type Measure } from './canvasText'

/** medição de mentira: 10 px por letra, 25 px por linha, quebra pela largura do contêiner */
const measure: Measure = (elements) =>
  elements.map((e) => {
    if (e.type !== 'text') return e
    const box = elements.find((c) => c.id === e.containerId)
    const max = box ? Math.floor((box.width - 10) / 10) : Infinity
    const lines = (e.text ?? '').split('\n').flatMap((l) => (l.length > max ? l.match(new RegExp(`.{1,${max}}`, 'g'))! : [l]))
    return { ...e, text: lines.join('\n'), width: Math.max(...lines.map((l) => l.length)) * 10, height: lines.length * 25 }
  })

const el = (patch: Partial<CanvasEl> & { id: string; type: string }): CanvasEl => ({
  x: 0,
  y: 0,
  width: 100,
  height: 50,
  version: 3,
  versionNonce: 1,
  ...patch
})

test('toque respeita rotação', () => {
  const rotated = el({ id: 't', type: 'text', width: 100, height: 20, angle: Math.PI / 2 })
  assert.deepEqual(hitTest([rotated], 50, 55), { kind: 'text', id: 't' })
  assert.equal(hitTest([rotated], 5, 10), null)
})

test('toque respeita a ordem e a folga', () => {
  const below = el({ id: 'a', type: 'text' })
  const above = el({ id: 'b', type: 'text' })
  assert.deepEqual(hitTest([below, above], 10, 10), { kind: 'text', id: 'b' })
  const cover = el({ id: 'c', type: 'rectangle', backgroundColor: '#fff' })
  assert.equal(hitTest([below, cover], 10, 10), null)
  const outline = el({ id: 'c', type: 'rectangle', backgroundColor: 'transparent' })
  assert.deepEqual(hitTest([below, outline], 10, 10), { kind: 'text', id: 'a' })
  assert.equal(hitTest([below], 105, 10), null)
  assert.deepEqual(hitTest([below], 105, 10, 8), { kind: 'text', id: 'a' })
  assert.equal(hitTest([{ ...below, isDeleted: true }], 10, 10), null)
})

test('toque na forma abre o texto preso a ela; board abre o board', () => {
  const box = el({ id: 'r', type: 'rectangle', width: 200, height: 100 })
  const label = el({ id: 't', type: 'text', x: 80, y: 40, width: 40, height: 20, containerId: 'r' })
  assert.deepEqual(hitTest([box, label], 5, 5), { kind: 'text', id: 't' })
  const board = el({ id: 'e', type: 'embeddable', link: 'heft-board://xyz' })
  assert.deepEqual(hitTest([board], 5, 5), { kind: 'board', boardId: 'xyz' })
  assert.deepEqual(hitTest([{ ...label, locked: true }], 90, 50), { kind: 'locked' })
})

test('editar muda só o texto tocado e sobe a versão', () => {
  const t = el({ id: 't', type: 'text', text: 'oi', originalText: 'oi', width: 20, height: 25, customData: { x: 1 } })
  const other = el({ id: 'o', type: 'rectangle' })
  const out = editText([other, t], 't', 'olá mundo', measure)
  assert.equal(out[0], other)
  assert.equal(out[1].text, 'olá mundo')
  assert.equal(out[1].width, 90)
  assert.equal(out[1].version, 4)
  assert.notEqual(out[1].versionNonce, 1)
  assert.deepEqual(out[1].customData, { x: 1 })
})

test('texto igual ou vazio não muda nada', () => {
  const list = [el({ id: 't', type: 'text', text: 'oi', originalText: 'oi' })]
  assert.equal(editText(list, 't', 'oi', measure), list)
  assert.equal(editText(list, 't', '   ', measure), list)
})

test('texto em contêiner continua ligado, quebra linha e a forma cresce', () => {
  const box = el({ id: 'r', type: 'rectangle', width: 110, height: 40, boundElements: [{ type: 'text', id: 't' }] })
  const t = el({ id: 't', type: 'text', text: 'a', originalText: 'a', containerId: 'r', textAlign: 'center', verticalAlign: 'middle' })
  const [c, out] = editText([box, t], 't', 'abcdefghij1234567890', measure)
  assert.equal(out.containerId, 'r')
  assert.equal(out.text, 'abcdefghij\n1234567890')
  assert.equal(out.originalText, 'abcdefghij1234567890')
  assert.equal(c.height, 60)
  assert.equal(c.version, 4)
  assert.equal(out.x + out.width / 2, 55)
  assert.equal(out.y + out.height / 2, 30)
})

test('texto novo entra por último, no ponto tocado', () => {
  const before = [el({ id: 'r', type: 'rectangle' })]
  const out = addText(before, { x: 40, y: 100 }, 'novo', { fontSize: 20, fontFamily: 5, color: '#000' }, measure, 'n')
  assert.equal(out.length, 2)
  assert.equal(out[0], before[0])
  assert.deepEqual([out[1].x, out[1].y, out[1].originalText], [40, 87.5, 'novo'])
  assert.equal(addText(before, { x: 0, y: 0 }, '  ', { fontSize: 20, fontFamily: 5, color: '#000' }, measure, 'n'), before)
})
