import assert from 'node:assert/strict'
import { test } from 'node:test'
import { FileSession, type SessionEvent, type SessionIO } from './session'

function setup(content = 'a') {
  const files = new Map([['nota.md', content]])
  const events: SessionEvent[] = []
  const io: SessionIO = {
    readFile: async (p) => {
      const text = files.get(p)
      if (text === undefined) throw new Error('não existe')
      return text
    },
    // mesma regra do motor: se o arquivo não é o que o editor viu, a outra versão vai para uma cópia
    writeFile: async (p, text, seen) => {
      const before = files.get(p)
      if (before === text) return
      const copy = seen !== undefined && before !== undefined && before !== seen ? 'outra versão.md' : undefined
      if (copy) files.set(copy, before!)
      files.set(p, text)
      return copy
    },
    takenPaths: async () => new Set([...files.keys()].map((p) => p.toLowerCase())),
    deviceName: () => 'iPhone'
  }
  const session = new FileSession(io, 'nota.md', content, (e) => events.push(e), 5)
  return { files, events, session }
}

test('grava a edição pendente', async () => {
  const { files, session } = setup()
  session.update('b')
  await session.flush()
  assert.equal(files.get('nota.md'), 'b')
  session.close()
})

test('mudança remota sem edição local só recarrega', async () => {
  const { files, events, session } = setup()
  files.set('nota.md', 'remoto')
  await session.externalChange()
  assert.equal(session.text, 'remoto')
  assert.deepEqual(events, [{ type: 'reload' }])
  assert.equal(files.size, 1)
  session.close()
})

test('mudança remota durante a edição mantém as duas versões', async () => {
  const { files, events, session } = setup()
  session.update('meu')
  files.set('nota.md', 'remoto')
  await session.flush()
  assert.equal(files.get('nota.md'), 'meu')
  assert.equal(files.get('outra versão.md'), 'remoto')
  assert.deepEqual(events, [{ type: 'kept', copy: 'outra versão.md' }])
  session.close()
})

test('o que só está no editor também é salvo na cópia', async () => {
  const { files, session } = setup()
  session.collect = () => session.update('digitando')
  files.set('nota.md', 'remoto')
  await session.externalChange()
  assert.deepEqual([...files.values()].sort(), ['digitando', 'remoto'])
  session.close()
})

test('apagado no GitHub durante a edição não descarta o que foi escrito', async () => {
  const { files, events, session } = setup()
  session.update('meu')
  files.delete('nota.md')
  await session.flush()
  assert.deepEqual([...files.values()], ['meu'])
  assert.ok(events.some((e) => e.type === 'gone' && !!e.copy))
  session.close()
})

test('só adota como visto o que o editor recebeu', async () => {
  const { files, events, session } = setup()
  files.set('nota.md', 'remoto 1')
  await session.externalChange()
  session.update('meu sobre o remoto 1')
  await session.flush()
  assert.equal(files.size, 1)
  assert.deepEqual(events, [{ type: 'reload' }])
  session.close()
})

test('depois de excluir ou renomear nada recria o arquivo', async () => {
  const { files, session } = setup()
  session.update('b')
  session.close()
  files.delete('nota.md')
  session.update('c')
  await session.flush()
  assert.equal(files.size, 0)
})
