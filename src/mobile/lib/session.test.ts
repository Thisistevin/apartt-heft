import assert from 'node:assert/strict'
import { test } from 'node:test'
import { FileSession, flushAll, settle, type SessionEvent, type SessionIO } from './session'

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
  return { files, events, session, io }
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
  session.onCollect(() => session.update('digitando'))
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

test('o que é digitado enquanto a cópia do apagado é gravada também é salvo', async () => {
  const { files, session, io } = setup()
  const write = io.writeFile
  let typed = false
  io.writeFile = async (...args) => {
    if (!typed) {
      typed = true
      session.update('meu e mais um pouco')
    }
    return write(...args)
  }
  session.update('meu')
  files.delete('nota.md')
  await session.flush()
  assert.deepEqual([...files.values()], ['meu e mais um pouco'])
  session.close()
})

test('gravação que falhou continua na fila depois de sair do arquivo', async () => {
  const { files, events, session, io } = setup()
  const write = io.writeFile
  io.writeFile = async () => {
    throw new Error('sem espaço')
  }
  session.update('b')
  await session.dispose()
  assert.equal(session.dirty, true)
  assert.deepEqual(events, [{ type: 'error', message: 'sem espaço' }])
  io.writeFile = write
  await flushAll()
  assert.equal(files.get('nota.md'), 'b')
  session.close()
})

test('reabrir espera a gravação anterior; se ela falhou, devolve o rascunho', async () => {
  const ok = setup()
  ok.session.update('b')
  void ok.session.dispose()
  assert.equal(await settle('nota.md'), null)
  assert.equal(ok.files.get('nota.md'), 'b')

  const bad = setup()
  bad.io.writeFile = async () => {
    throw new Error('sem espaço')
  }
  bad.session.update('b')
  void bad.session.dispose()
  assert.deepEqual(await settle('nota.md'), { base: 'a', text: 'b' })
})
