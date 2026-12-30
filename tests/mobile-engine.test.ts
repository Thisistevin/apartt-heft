import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createEngine, createMemoryStore, EngineError, type Store } from '../src/mobile/engine'
import { createFakeGithub, fakeOrigin } from './support/fakeGithub'

const nwo = 'heft/vault'
const path = 'Notas.md'
const clock = () => new Date(2026, 11, 30, 14, 32)
const token = () => ['fake', crypto.randomUUID()].join('-')
const hasKind = (kind: EngineError['kind']) => (error: unknown) => error instanceof EngineError && error.kind === kind

function gate() {
  let start!: () => void
  let release!: () => void
  const started = new Promise<void>((resolve) => { start = resolve })
  const released = new Promise<void>((resolve) => { release = resolve })
  return { start, release, started, released }
}

async function fixture(fake = createFakeGithub(), store = createMemoryStore()) {
  const options = { fetch: fake.fetch, store, apiBase: fakeOrigin, now: clock, autoSync: false }
  const engine = createEngine(options)
  await engine.init()
  await engine.connect(`  ${token()}  `)
  await engine.openVault(nwo)
  return { engine, fake, options }
}

test('primeira carga filtra a árvore, decodifica UTF-8 e reabre offline', async () => {
  const fake = createFakeGithub({
    'a.md': 'primeiro',
    'Rascunhos/ação #1.md': '\uFEFFação, 日本語 e 🖋️\r\n'.repeat(8),
    'Rascunhos/Referência.markdown': 'referência',
    'Z.heft.json': '{}',
    '.privado.md': 'invisível',
    'Rascunhos/.interno/a.md': 'invisível',
    'node_modules/pacote.md': 'invisível',
    'Rascunhos/node_modules/pacote.md': 'invisível',
    'link.md': { text: 'a.md', mode: '120000' },
    'sub.md': { text: 'submódulo', mode: '160000', type: 'commit' },
    'config.json': '{}'
  })
  fake.repoPageSize = 1
  fake.addRepo('heft/segundo', {})
  const { engine, options } = await fixture(fake)
  assert.deepEqual(await engine.listTree(), [
    { name: 'Rascunhos', path: 'Rascunhos', kind: 'dir', children: [
      { name: 'ação #1.md', path: 'Rascunhos/ação #1.md', kind: 'file' },
      { name: 'Referência.markdown', path: 'Rascunhos/Referência.markdown', kind: 'file' }
    ] },
    { name: 'a.md', path: 'a.md', kind: 'file' },
    { name: 'Z.heft.json', path: 'Z.heft.json', kind: 'file' }
  ])
  const text = '\uFEFFação, 日本語 e 🖋️\r\n'.repeat(8)
  assert.equal(await engine.readFile('Rascunhos/ação #1.md'), text)
  assert.equal(fake.requests.filter(({ path }) => path.includes('/git/blobs/')).length, 4)
  assert.deepEqual((await engine.listRepos()).map((repo) => repo.nameWithOwner), [nwo, 'heft/segundo'])
  assert.ok(fake.requests.every(({ cache }) => cache === 'no-store'))
  await engine.setDeviceName('  iPhone\n de  teste  ')
  await engine.writeFile('local.md', 'edição offline')
  fake.offline = true
  const reopened = createEngine(options)
  const cached = await reopened.init()
  assert.equal(cached.account?.login, 'heft-teste')
  assert.equal(cached.vault?.nwo, nwo)
  assert.deepEqual(reopened.device(), engine.device())
  assert.equal(await reopened.readFile('local.md'), 'edição offline')
  assert.equal((await reopened.openVault('HEFT/VAULT')).nwo, nwo)
  await assert.rejects(reopened.openVault('heft/segundo'), /Sincronize/)
  assert.equal(reopened.state().pending, 1)
  assert.equal(reopened.state().phase, 'offline')
})

test('limita o download a seis blobs em paralelo', async () => {
  const fake = createFakeGithub(Object.fromEntries(Array.from({ length: 15 }, (_, index) => [`${index}.md`, String(index)])))
  const limited = gate()
  fake.intercept = async (request) => {
    if (!request.url.includes('/git/blobs/')) return
    if (fake.peakBlobs === 6) limited.start()
    await limited.released
  }
  const opening = fixture(fake)
  await limited.started
  assert.equal(fake.requests.filter(({ path }) => path.includes('/git/blobs/')).length, 6)
  limited.release()
  const { engine } = await opening
  assert.equal((await engine.listTree()).length, 15)
  assert.equal(fake.peakBlobs, 6)
})

test('envia um commit com edição, criação aninhada e remoção, e baixa mudanças remotas', async () => {
  const fake = createFakeGithub({ [path]: { text: 'base', mode: '100755' }, 'Remover.md': 'tchau', 'estilo.css': 'preservado' })
  fake.treeResponseRecursive = false
  const { engine } = await fixture(fake)
  const events: string[][] = []
  const unsubscribe = engine.onFilesChanged((paths) => events.push(paths))
  const phases: string[] = []
  engine.onState((state) => phases.push(state.phase))
  await engine.setDeviceName('iPhone do Heft')
  await engine.writeFile(path, 'Olá, 世界 🤝')
  await engine.writeFile('pasta/Outro #.md', 'novo')
  await engine.remove('Remover.md')
  assert.deepEqual(events, [])
  assert.equal(engine.state().pending, 3)
  const sync = engine.sync()
  assert.equal(engine.sync(), sync)
  assert.equal((await sync).pending, 0)
  assert.equal(fake.commits.length, 1)
  assert.match(fake.commits[0].message, /Heft-Device: iPhone do Heft/)
  assert.match(fake.commits[0].message, /Heft-Device-Id: /)
  assert.ok(fake.patches.every(({ force }) => force === false))
  assert.equal(fake.treeChanges[0].tree.find(({ path: item }) => item === path)?.mode, '100755')
  assert.equal(fake.treeChanges[0].tree.find(({ path }) => path === 'Remover.md')?.sha, null)
  assert.equal(fake.text(path), 'Olá, 世界 🤝')
  assert.equal(fake.text('pasta/Outro #.md'), 'novo')
  assert.equal(fake.text('Remover.md'), null)
  assert.equal(fake.text('estilo.css'), 'preservado')
  fake.edit({ path, text: 'remoto\r\n🎉' })
  fake.edit({ path: 'pasta/Outro #.md', text: null })
  assert.equal((await engine.sync()).phase, 'idle')
  assert.equal(await engine.readFile(path), 'remoto\r\n🎉')
  await assert.rejects(engine.readFile('pasta/Outro #.md'), hasKind('not-found'))
  assert.deepEqual(events.flat().sort(), [path, 'pasta/Outro #.md'].sort())
  assert.ok(phases.includes('syncing'))
  assert.equal(phases.at(-1), 'idle')
  unsubscribe()
  await engine.sync()
  assert.equal(fake.commits.length, 1)
})

test('converge quando só updatedAt difere e não agenda conteúdo equivalente', async () => {
  const sketch = 'Cena.heft.json'
  const data = (text: string, updatedAt: number) => JSON.stringify({ text, updatedAt })
  const { engine, fake } = await fixture(createFakeGithub({ [sketch]: data('base', 0) }))
  await engine.writeFile(sketch, data('base', 1))
  assert.equal(engine.state().pending, 0)
  await engine.writeFile(sketch, data('mesma edição', 2))
  fake.edit({ path: sketch, text: data('mesma edição', 3) })
  const state = await engine.sync()
  assert.equal(state.pending, 0)
  assert.deepEqual(state.conflicts, [])
  assert.equal(fake.commits.length, 0)
  assert.equal(await engine.readFile(sketch), data('mesma edição', 3))
})

for (const [side, local, remote] of [
  ['edições dos dois lados', 'local', 'remota'],
  ['exclusão remota', 'local', null],
  ['exclusão local', null, 'remota']
] as const) {
  for (const choice of ['mine', 'theirs', 'both'] as const) {
    test(`resolve ${choice} com ${side}`, async () => {
      const file = 'Planos/ação #1.md'
      const copy = 'Planos/ação #1 (iPhone, 30-12 14h32).md'
      const { engine, fake } = await fixture(createFakeGithub({ [file]: 'base' }))
      if (local === null) await engine.remove(file)
      else await engine.writeFile(file, local)
      await engine.writeFile('Sem conflito.md', 'enviar já')
      const remoteAt = '2026-12-30T16:20:00.000Z'
      fake.edit({ path: file, text: remote, device: 'Mac', at: remoteAt })
      const [conflict] = (await engine.sync()).conflicts
      assert.deepEqual(conflict, {
        path: file, remoteSha: fake.sha(file), localDeleted: local === null, remoteDevice: 'Mac', remoteAt
      })
      assert.ok(fake.requests.some(({ path }) => path.includes('path=Planos%2Fa%C3%A7%C3%A3o+%231.md')))
      assert.equal(fake.text('Sem conflito.md'), 'enviar já')
      const state = await engine.resolve({ path: file, remoteSha: conflict.remoteSha, choice })
      assert.equal(state.pending, 0)
      assert.deepEqual(state.conflicts, [])
      const expected = choice === 'mine' || (choice === 'both' && remote === null) ? local : remote
      const keptCopy = choice === 'both' && local !== null && remote !== null ? local : null
      assert.equal(fake.text(file), expected)
      assert.equal(fake.text(copy), keptCopy)
      if (expected === null) await assert.rejects(engine.readFile(file), hasKind('not-found'))
      else assert.equal(await engine.readFile(file), expected)
      if (keptCopy) assert.equal(await engine.readFile(copy), keptCopy)
    })
  }
}

test('escolha vencida devolve a versão remota atual sem substituir a local', async () => {
  const { engine, fake } = await fixture()
  await engine.writeFile(path, 'local')
  fake.edit({ path, text: 'remota 1' })
  const [first] = (await engine.sync()).conflicts
  fake.edit({ path, text: 'remota 2', device: 'Mac 2' })
  const state = await engine.resolve({ path, remoteSha: first.remoteSha, choice: 'theirs' })
  assert.equal(state.conflicts[0].remoteSha, fake.sha(path))
  assert.equal(state.conflicts[0].remoteDevice, 'Mac 2')
  assert.equal(await engine.readFile(path), 'local')
  assert.equal(fake.text(path), 'remota 2')
  assert.equal(fake.commits.length, 0)
})

test('escolha perde a validade se o branch muda enquanto envia a cópia', async () => {
  const { engine, fake } = await fixture()
  await engine.writeFile(path, 'local')
  fake.edit({ path, text: 'remota 1' })
  const [first] = (await engine.sync()).conflicts
  fake.raceNextPatch({ path, text: 'remota 2' })
  const state = await engine.resolve({ path, remoteSha: first.remoteSha, choice: 'both' })
  assert.equal(state.conflicts[0].remoteSha, fake.sha(path))
  assert.equal(await engine.readFile(path), 'local')
  assert.equal(fake.text('Notas (iPhone, 30-12 14h32).md'), null)
})

test('a falha de metadados do último commit não impede o envio dos demais arquivos', async () => {
  const { engine, fake } = await fixture()
  await engine.writeFile(path, 'local')
  await engine.writeFile('Outra.md', 'local')
  fake.edit({ path, text: 'remota' })
  fake.failNext('GET', /\/commits\?/, 503)
  const state = await engine.sync()
  assert.equal(state.phase, 'idle')
  assert.equal(state.conflicts[0].remoteDevice, undefined)
  assert.equal(fake.text('Outra.md'), 'local')
})

test('ref concorrente reinicia pelo download e preserva o commit do outro aparelho', async () => {
  const { engine, fake } = await fixture()
  await engine.writeFile(path, 'local')
  fake.raceNextPatch({ path: 'concorrente.md', text: 'do Mac' })
  const state = await engine.sync()
  assert.equal(state.pending, 0)
  assert.equal(fake.patches.length, 2)
  assert.equal(fake.text(path), 'local')
  assert.equal(await engine.readFile('concorrente.md'), 'do Mac')
})

test('limita a três novas tentativas com ref concorrente', async () => {
  const { engine, fake } = await fixture()
  await engine.writeFile(path, 'local')
  for (let index = 0; index < 4; index++) fake.raceNextPatch({ path: 'concorrente.md', text: String(index) })
  const state = await engine.sync()
  assert.equal(state.phase, 'error')
  assert.equal(state.pending, 1)
  assert.equal(fake.patches.length, 4)
  assert.equal(await engine.readFile(path), 'local')
  assert.equal(fake.text(path), '# Heft')
})

test('download em andamento não sobrescreve edição local', async () => {
  const { engine, fake } = await fixture()
  fake.edit({ path, text: 'baixando' })
  const downloading = gate()
  fake.intercept = async (request) => {
    if (request.url.includes('/git/blobs/')) {
      downloading.start()
      await downloading.released
    }
  }
  const syncing = engine.sync()
  await downloading.started
  await engine.writeFile(path, 'digitado durante o download')
  downloading.release()
  const state = await syncing
  assert.equal(state.pending, 1)
  assert.equal(state.conflicts.length, 1)
  assert.equal(await engine.readFile(path), 'digitado durante o download')
  assert.equal(fake.text(path), 'baixando')
})

test('edição, rename e remoção durante envio ficam pendentes após reconhecer o commit', async () => {
  const { engine, fake, options } = await fixture()
  await engine.writeFile(path, 'primeira edição')
  await engine.writeFile('Antes.md', 'renomear')
  await engine.writeFile('Remover.md', 'remover')
  const pushing = gate()
  fake.intercept = async (request) => {
    if (request.method === 'PATCH') {
      pushing.start()
      await pushing.released
    }
  }
  const syncing = engine.sync()
  await pushing.started
  await engine.writeFile(path, 'segunda edição')
  await engine.rename('Antes.md', 'pasta/Depois.md')
  await engine.remove('Remover.md')
  pushing.release()
  assert.equal((await syncing).pending, 4)
  assert.equal(fake.text(path), 'primeira edição')
  assert.equal(fake.text('Antes.md'), 'renomear')
  assert.equal(fake.text('Remover.md'), 'remover')

  const reopened = createEngine(options)
  await reopened.init()
  assert.equal(reopened.state().pending, 4)
  assert.equal(await reopened.readFile(path), 'segunda edição')
  assert.equal(await reopened.readFile('pasta/Depois.md'), 'renomear')
  assert.equal((await reopened.sync()).pending, 0)
  assert.equal(fake.text(path), 'segunda edição')
  assert.equal(fake.text('Antes.md'), null)
  assert.equal(fake.text('pasta/Depois.md'), 'renomear')
  assert.equal(fake.text('Remover.md'), null)
})

test('rename é atômico e recusa um destino existente sem diferenciar maiúsculas', async () => {
  const { engine, fake } = await fixture(createFakeGithub({ [path]: 'texto', 'Quase.md': 'preservar' }))
  await assert.rejects(engine.rename(path, 'qUaSe.MD'), /Já existe/)
  assert.equal(await engine.readFile(path), 'texto')
  await engine.rename(path, 'pasta/Destino.md')
  assert.equal(engine.state().pending, 2)
  assert.equal(await engine.readFile('pasta/Destino.md'), 'texto')
  assert.equal((await engine.sync()).pending, 0)
  assert.equal(fake.text('Quase.md'), 'preservar')
  assert.equal(fake.text(path), null)
})

test('401, 403, 404 na escrita, limite de taxa, offline e token ausente das mensagens', async () => {
  const fake = createFakeGithub()
  const store = createMemoryStore()
  const engine = createEngine({ fetch: fake.fetch, apiBase: fakeOrigin, store, autoSync: false })
  await engine.init()
  const firstToken = token()
  fake.failNext('GET', /^\/user$/, 401)
  await assert.rejects(engine.connect(firstToken), hasKind('auth'))
  assert.ok((await store.load()).session === undefined, 'Uma credencial rejeitada foi persistida.')
  await engine.connect(firstToken)
  await engine.openVault(nwo)
  await engine.writeFile(path, 'pendente')
  for (const code of [403, 404]) {
    fake.failNext('POST', /\/git\/trees$/, code)
    const state = await engine.sync()
    assert.equal(state.phase, 'error')
    assert.match(state.message ?? '', /Contents: Read and write/)
    assert.ok(!(state.message ?? '').includes(firstToken), 'Mensagem de permissão inclui credencial.')
  }
  fake.failNext('GET', /\/git\/ref\//, 403, { 'x-ratelimit-remaining': '0' })
  assert.match((await engine.sync()).message ?? '', /Limite/)
  fake.failNext('GET', /\/git\/ref\//, 401)
  assert.equal((await engine.sync()).phase, 'auth')
  fake.intercept = (request) => { throw new Error(request.headers.get('authorization') ?? '') }
  const state = await engine.sync()
  assert.equal(state.phase, 'offline')
  assert.ok(!(state.message ?? '').includes(firstToken), 'Mensagem de rede inclui credencial.')
  assert.equal(state.pending, 1)
  assert.ok(fake.requests.every(({ path }) => !path.includes(firstToken)), 'URL registrada inclui credencial.')
})

test('vault vazio, árvore truncada e falha de cache preservam versões anteriores', async () => {
  const memory = createMemoryStore()
  let unavailable = false
  const store: Store = {
    load: memory.load,
    async save(change) {
      if (unavailable && change.files?.length) throw new Error('Cache de teste indisponível.')
      await memory.save(change)
    }
  }
  const { engine, fake } = await fixture(createFakeGithub(), store)
  fake.addRepo('heft/vazio', null)
  await assert.rejects(engine.openVault('heft/vazio'), hasKind('empty-repo'))
  await assert.rejects(engine.openVault('heft/../vazio'), hasKind('not-found'))
  fake.edit({ path, text: 'nova base' })
  fake.truncated = true
  assert.match((await engine.sync()).message ?? '', /árvore incompleta/)
  assert.equal(await engine.readFile(path), '# Heft')
  fake.truncated = false
  unavailable = true
  assert.match((await engine.sync()).message ?? '', /cache/)
  assert.equal(await engine.readFile(path), '# Heft')
  unavailable = false
  await engine.sync()
  assert.equal(await engine.readFile(path), 'nova base')
})

test('troca de vault revalida pendências depois do download', async () => {
  const { engine, fake } = await fixture()
  fake.addRepo('heft/outro', { 'Nova.md': 'outro' }, 'feature/ano+novo')
  const downloading = gate()
  fake.intercept = async (request) => {
    if (request.url.includes('/outro/git/blobs/')) {
      downloading.start()
      await downloading.released
    }
  }
  const opening = engine.openVault('heft/outro')
  await downloading.started
  await engine.writeFile(path, 'edição durante a troca')
  downloading.release()
  await assert.rejects(opening, /Sincronize/)
  assert.equal(await engine.readFile(path), 'edição durante a troca')
  assert.ok(fake.requests.some(({ path }) => path.endsWith('/ref/heads/feature/ano%2Bnovo')))
})

test('preserva um symlink remoto quando a edição tenta usar o mesmo caminho', async () => {
  const { engine, fake } = await fixture(createFakeGithub({ 'Link.md': { mode: '120000', text: 'origem.md' } }))
  await engine.writeFile('Link.md', 'arquivo do usuário')
  const state = await engine.sync()
  assert.equal(state.phase, 'error')
  assert.equal(state.pending, 1)
  assert.equal(await engine.readFile('Link.md'), 'arquivo do usuário')
  assert.equal(fake.text('Link.md'), 'origem.md')
  assert.equal(fake.patches.length, 0)
})

test('um download não substitui texto que o usuário acabou de repor à versão base', async () => {
  const { engine, fake } = await fixture()
  await engine.writeFile(path, 'edição intermediária')
  fake.edit({ path, text: 'baixando' })
  const downloading = gate()
  fake.intercept = async (request) => {
    if (request.url.includes('/git/blobs/')) {
      downloading.start()
      await downloading.released
    }
  }
  const syncing = engine.sync()
  await downloading.started
  await engine.writeFile(path, '# Heft')
  downloading.release()
  await syncing
  assert.equal(await engine.readFile(path), '# Heft')
  assert.equal(fake.text(path), 'baixando')
})

test('envio automático espera 20 s desde a última gravação e reage aos eventos do app', async (context) => {
  const restore = new Map<string, PropertyDescriptor | undefined>()
  const replace = (name: string, value: unknown) => {
    restore.set(name, Object.getOwnPropertyDescriptor(globalThis, name))
    Object.defineProperty(globalThis, name, { value, configurable: true })
  }
  const documentEvents = new EventTarget()
  const windowEvents = new EventTarget()
  let persisted = 0
  replace('document', documentEvents)
  replace('window', windowEvents)
  replace('navigator', { storage: { async persist() { persisted++; return false } } })
  context.after(() => {
    for (const [name, descriptor] of restore) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor)
      else Reflect.deleteProperty(globalThis, name)
    }
  })
  context.mock.timers.enable({ apis: ['setTimeout'] })
  const fake = createFakeGithub()
  const engine = createEngine({ fetch: fake.fetch, store: createMemoryStore(), apiBase: fakeOrigin })
  await engine.init()
  assert.equal(persisted, 1)
  await engine.connect(token())
  await engine.openVault(nwo)

  function completed(trigger: () => void): Promise<void> {
    return new Promise((resolve) => {
      const remove = engine.onState((state) => {
        if (state.phase !== 'idle' || state.pending) return
        remove()
        resolve()
      })
      trigger()
    })
  }

  await engine.writeFile(path, 'primeira')
  context.mock.timers.tick(10_000)
  await engine.writeFile(path, 'segunda')
  context.mock.timers.tick(19_999)
  assert.equal(fake.commits.length, 0)
  await completed(() => context.mock.timers.tick(1))
  assert.equal(fake.text(path), 'segunda')

  for (const [eventTarget, type] of [
    [documentEvents, 'visibilitychange'],
    [documentEvents, 'visibilitychange'],
    [windowEvents, 'pagehide'],
    [windowEvents, 'online']
  ] as const) {
    const text = `mudança no evento ${type}`
    fake.edit({ path, text })
    await completed(() => eventTarget.dispatchEvent(new Event(type)))
    assert.equal(await engine.readFile(path), text)
  }
  await engine.disconnect()
})

test('não envia credenciais sem prefixo de teste a uma API alternativa', async () => {
  let calls = 0
  const engine = createEngine({
    apiBase: fakeOrigin, autoSync: false, store: createMemoryStore(),
    fetch: async () => { calls++; return new Response() }
  })
  await engine.init()
  await assert.rejects(engine.connect(`sintetico-${crypto.randomUUID()}`), hasKind('auth'))
  assert.equal(calls, 0)
})

test('validação rejeitada preserva a sessão e desconexão limpa o cache', async () => {
  const { engine, fake, options } = await fixture()
  await engine.writeFile(path, 'edição local')
  fake.failNext('GET', /^\/user$/, 401)
  await assert.rejects(engine.connect(token()), hasKind('auth'))
  assert.equal((await createEngine(options).init()).account?.login, 'heft-teste')
  assert.equal(await engine.readFile(path), 'edição local')
  await engine.disconnect()
  assert.equal(engine.state().pending, 0)
  const cleared = await options.store.load()
  assert.ok(cleared.session === undefined, 'A sessão ainda está no cache.')
  assert.equal(cleared.vault, undefined)
  assert.equal(cleared.device, undefined)
  assert.deepEqual(cleared.files, [])
  await engine.connect(token())
  const reopened = createEngine(options)
  const { vault } = await reopened.init()
  assert.equal(vault, null)
  assert.deepEqual(reopened.device(), engine.device())
})

test('gravação de um editor desatualizado guarda em cópia a versão trazida pelo sync', async () => {
  const { engine, fake } = await fixture(createFakeGithub({ [path]: 'base' }))
  fake.edit({ path, text: 'do Mac' })
  await engine.sync()
  const copy = await engine.writeFile(path, 'do iPhone', 'base')
  assert.ok(copy && copy !== path)
  assert.equal(await engine.readFile(copy), 'do Mac')
  assert.equal(await engine.readFile(path), 'do iPhone')
  assert.equal(await engine.writeFile(path, 'do iPhone 2', 'do iPhone'), undefined)
  assert.equal((await engine.sync()).pending, 0)
})
