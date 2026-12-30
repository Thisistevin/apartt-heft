// Sync do app de desktop contra repositórios bare em pasta temporária: "mac" roda o código do app,
// "phone" simula outro aparelho com git puro. Nada aqui usa rede, `gh` ou a configuração global do git.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { after, before, describe, test } from 'node:test'
import { pathToFileURL } from 'node:url'
import type * as Github from '../src/main/github'
import type * as Vault from '../src/main/vault'
import { commitMessage, type ConflictChoice, type ConflictInfo } from '../src/shared/sync'

process.env.GIT_CONFIG_GLOBAL = '/dev/null'
process.env.GIT_CONFIG_NOSYSTEM = '1'

const temp = realpathSync(mkdtempSync(join(tmpdir(), 'heft-desktop-sync-')))
const mac = { id: 'id-mac', name: 'Mac do João' }
const phone = { id: 'id-phone', name: 'iPhone' }
const silent = (): void => undefined
let github: typeof Github
let vault: typeof Vault

before(async () => {
  // Empacota o main aqui, com `electron` simulado, para não depender do runner.
  const { build } = createRequire(join(process.cwd(), 'package.json'))('esbuild')
  await build({
    stdin: {
      contents: "export * as github from './src/main/github'; export * as vault from './src/main/vault'",
      resolveDir: process.cwd()
    },
    outfile: join(temp, 'main.mjs'),
    bundle: true,
    platform: 'node',
    format: 'esm',
    plugins: [{
      name: 'electron-simulado',
      setup(b: any) {
        b.onResolve({ filter: /^electron$/ }, () => ({ path: 'electron', namespace: 'fake' }))
        b.onLoad({ filter: /.*/, namespace: 'fake' }, () => ({ contents: 'export const dialog = {}, shell = {}' }))
      }
    }]
  })
  ;({ github, vault } = await import(pathToFileURL(join(temp, 'main.mjs')).href))
})
after(() => rmSync(temp, { recursive: true, force: true }))

function git(cwd: string, ...args: string[]): string {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
}

function put(root: string, files: Record<string, string | Buffer | null>): void {
  for (const [path, content] of Object.entries(files)) {
    const file = join(root, path)
    if (content === null) rmSync(file)
    else {
      mkdirSync(dirname(file), { recursive: true })
      writeFileSync(file, content)
    }
  }
}

const read = (root: string, path: string): string => readFileSync(join(root, path), 'utf8')
const heft = (markdown: string, updatedAt = '2026-01-01T00:00:00.000Z'): string =>
  JSON.stringify({ type: 'apartt-heft', version: 2, markdown, updatedAt }, null, 2) + '\n'

let count = 0
function setup(seed: Record<string, string | Buffer>): { bare: string; a: string; b: string } {
  const dir = join(temp, `caso-${++count}`)
  const [bare, a, b] = ['bare.git', 'mac', 'phone'].map((name) => join(dir, name))
  mkdirSync(dir)
  git(dir, 'init', '-q', '--bare', '-b', 'main', bare)
  for (const root of [a, b]) {
    git(dir, 'clone', '-q', bare, root)
    git(root, 'config', 'user.name', 'Teste')
    git(root, 'config', 'user.email', 'teste@localhost')
    git(root, 'symbolic-ref', 'HEAD', 'refs/heads/main')
    if (root === a) {
      put(a, seed)
      git(a, 'add', '-A')
      git(a, 'commit', '-q', '-m', 'base')
      git(a, 'push', '-q', '-u', 'origin', 'main')
    }
  }
  return { bare, a, b }
}

function pushFromPhone(b: string, files: Record<string, string | Buffer | null>): void {
  put(b, files)
  git(b, 'add', '-A')
  git(b, 'commit', '-q', '-m', commitMessage(phone))
  git(b, 'push', '-q', 'origin', 'main')
}

const sync = (root: string, conflicts: ConflictInfo[] = [], choice: ConflictChoice = 'both') =>
  github.sync(root, {
    root,
    device: mac,
    resolutions: conflicts.map(({ path, remoteSha }) => ({ path, remoteSha, choice }))
  }, silent)

/** Pasta limpa, sem merge pela metade; se `sent`, igual ao GitHub. */
function assertSettled(root: string, sent = true): void {
  assert.equal(git(root, 'status', '--porcelain'), '')
  for (const name of ['MERGE_HEAD', 'rebase-merge', 'rebase-apply', 'index.lock']) {
    assert.equal(existsSync(join(root, '.git', name)), false, name)
  }
  if (sent) assert.equal(git(root, 'rev-parse', 'HEAD'), git(root, 'ls-remote', 'origin', 'refs/heads/main').split('\t')[0] + '\n')
}

/** Os dois lados mudam `path`; devolve os conflitos do sync. */
async function conflicted(path: string, base: string, ours: string | null, theirs: string | null) {
  const repo = setup({ [path]: base, 'outro.md': 'x\n' })
  pushFromPhone(repo.b, { [path]: theirs })
  put(repo.a, { [path]: ours })
  const result = await sync(repo.a)
  assert.equal(result.ok, false)
  assert.equal(result.conflicts?.length, 1)
  assertSettled(repo.a, false)
  return { ...repo, conflicts: result.conflicts! }
}

describe('checkRemote', { concurrency: 6 }, () => {
  test('sem alteração local, baixa com fast-forward', async () => {
    const { a, b } = setup({ 'n.md': 'um\n' })
    pushFromPhone(b, { 'n.md': 'dois\n', 'pasta/novo.md': 'novo\n' })
    assert.deepEqual(await github.checkRemote(a), { ok: true, updated: true, conflicts: [] })
    assert.equal(read(a, 'n.md'), 'dois\n')
    assert.equal(read(a, 'pasta/novo.md'), 'novo\n')
    assertSettled(a)
    assert.deepEqual(await github.checkRemote(a), { ok: true, updated: false, conflicts: [] })
  })

  test('com alteração local, só informa os conflitos e não toca em nada', async () => {
    const { a, b } = setup({ 'n.heft.json': heft('base'), 'livre.md': 'x\n', 'sai.md': 'x\n' })
    pushFromPhone(b, { 'n.heft.json': heft('phone'), 'livre.md': 'y\n', 'sai.md': 'z\n', 'novo.md': 'do phone\n' })
    put(a, { 'n.heft.json': heft('mac'), 'sai.md': null, 'novo.md': 'do mac\n' })
    const head = git(a, 'rev-parse', 'HEAD')
    const status = git(a, 'status', '--porcelain')
    const result = await github.checkRemote(a)
    assert.equal(result.ok, true)
    assert.equal(result.updated, false)
    const byPath = Object.fromEntries(result.conflicts.map((c) => [c.path, c]))
    assert.deepEqual(Object.keys(byPath).sort(), ['n.heft.json', 'novo.md', 'sai.md'])
    assert.equal(byPath['sai.md'].localDeleted, true)
    assert.equal(byPath['n.heft.json'].remoteDevice, 'iPhone')
    assert.equal(byPath['n.heft.json'].remoteSha, git(b, 'rev-parse', 'HEAD:n.heft.json').trim())
    assert.ok(Date.now() - Date.parse(byPath['n.heft.json'].remoteAt!) < 60_000)
    assert.equal(git(a, 'rev-parse', 'HEAD'), head)
    assert.equal(git(a, 'status', '--porcelain'), status)
    assert.equal(read(a, 'livre.md'), 'x\n')
  })

  test('não sobrescreve arquivo local ignorado pelo git', async () => {
    const { a, b } = setup({ '.gitignore': 'segredo.md\n' })
    put(a, { 'segredo.md': 'só aqui\n' })
    put(b, { 'segredo.md': 'do phone\n' })
    git(b, 'add', '-f', 'segredo.md')
    pushFromPhone(b, {})
    assert.equal((await github.checkRemote(a)).updated, false)
    assert.equal((await sync(a)).ok, false)
    assert.equal(read(a, 'segredo.md'), 'só aqui\n')
  })

  test('sem remote, fora do ar, remote vazio ou ocupado: ok false, sem exceção', async () => {
    const { bare, a } = setup({ 'n.md': 'um\n' })
    const [first, second] = await Promise.all([github.checkRemote(a), github.checkRemote(a)])
    assert.deepEqual([first.ok, second.ok].sort(), [false, true])
    // o sync pedido pelo usuário espera a checagem em vez de falhar
    const [checked, synced] = await Promise.all([github.checkRemote(a), sync(a)])
    assert.deepEqual([checked.ok, synced.ok], [true, true])
    rmSync(bare, { recursive: true })
    assert.equal((await github.checkRemote(a)).ok, false)
    git(a, 'remote', 'remove', 'origin')
    assert.equal((await github.checkRemote(a)).ok, false)
    const plain = join(temp, 'sem-git')
    mkdirSync(plain)
    assert.equal((await github.checkRemote(plain)).ok, false)
  })
})

describe('sync', { concurrency: 6 }, () => {
  test('junta alterações em arquivos diferentes, com nome do aparelho no commit', async () => {
    const { a, b } = setup({ 'a.md': 'a\n', 'b.md': 'b\n', 'c.md': 'c\n' })
    pushFromPhone(b, { 'b.md': 'b do phone\n', 'c.md': null })
    put(a, { 'a.md': 'a do mac\n', 'Notas/Ação à toa.md': 'acento\n' })
    assert.equal((await sync(a)).ok, true)
    assertSettled(a)
    assert.deepEqual([read(a, 'a.md'), read(a, 'b.md'), existsSync(join(a, 'c.md'))], ['a do mac\n', 'b do phone\n', false])
    assert.match(git(a, 'log', '-1', '--format=%B'), /^Heft sync \(Mac do João\): .*\n\nHeft-Device: Mac do João\nHeft-Device-Id: id-mac/)
    git(b, 'pull', '-q')
    assert.equal(read(b, 'Notas/Ação à toa.md'), 'acento\n')
  })

  for (const choice of ['mine', 'theirs', 'both'] as const) {
    test(`escolha "${choice}" em arquivo com acento e espaço`, async () => {
      const path = 'Minhas anotações/Ação nº 1.heft.json'
      const { a, conflicts } = await conflicted(path, heft('base'), heft('mac'), heft('phone'))
      assert.equal(conflicts[0].path, path)
      assert.match(git(a, 'log', '-1', '--format=%s'), /^Heft sync \(Mac do João\)/)
      const result = await sync(a, conflicts, choice)
      assert.equal(result.ok, true, result.message)
      assertSettled(a)
      assert.equal(read(a, path), heft(choice === 'mine' ? 'mac' : 'phone'))
      const copies = readdirSync(join(a, 'Minhas anotações')).filter((name) => name !== 'Ação nº 1.heft.json')
      assert.equal(copies.length, choice === 'both' ? 1 : 0)
      if (choice === 'both') {
        assert.match(copies[0].normalize('NFC'), /^Ação nº 1 \(Mac do João, .*\)\.heft\.json$/)
        assert.equal(read(a, `Minhas anotações/${copies[0]}`), heft('mac'))
      }
      // as duas versões continuam no histórico
      assert.equal(git(a, 'show', `HEAD^1:${path}`), heft('mac'))
      assert.equal(git(a, 'show', `HEAD^2:${path}`), heft('phone'))
    })

    test(`exclusões com "${choice}"`, async () => {
      const remote = await conflicted('n.md', 'base\n', 'mac\n', null)
      assert.deepEqual([remote.conflicts[0].remoteSha, remote.conflicts[0].localDeleted], [null, false])
      assert.equal(remote.conflicts[0].remoteDevice, 'iPhone')
      assert.equal((await sync(remote.a, remote.conflicts, choice)).ok, true)
      assertSettled(remote.a)
      assert.equal(existsSync(join(remote.a, 'n.md')), choice !== 'theirs')

      const local = await conflicted('n.md', 'base\n', null, 'phone\n')
      assert.equal(local.conflicts[0].localDeleted, true)
      assert.equal((await sync(local.a, local.conflicts, choice)).ok, true)
      assertSettled(local.a)
      assert.equal(existsSync(join(local.a, 'n.md')), choice !== 'mine')
      assert.equal(readdirSync(local.a).length, choice === 'mine' ? 2 : 3) // .git, outro.md e, se mantido, n.md
    })
  }

  test('escolha vencida pergunta de novo', async () => {
    const { a, b, conflicts } = await conflicted('n.heft.json', heft('base'), heft('mac'), heft('phone'))
    pushFromPhone(b, { 'n.heft.json': heft('phone 2') })
    const again = await sync(a, conflicts, 'theirs')
    assert.equal(again.ok, false)
    assert.notEqual(again.conflicts![0].remoteSha, conflicts[0].remoteSha)
    assert.equal(read(a, 'n.heft.json'), heft('mac'))
    assertSettled(a, false)
    assert.equal((await sync(a, again.conflicts, 'theirs')).ok, true)
    assert.equal(read(a, 'n.heft.json'), heft('phone 2'))
  })

  test('um conflito sem resposta segura o envio de todos', async () => {
    const { a, b, bare } = setup({ 'a.heft.json': heft('0'), 'b.heft.json': heft('0') })
    pushFromPhone(b, { 'a.heft.json': heft('p'), 'b.heft.json': heft('p') })
    put(a, { 'a.heft.json': heft('m'), 'b.heft.json': heft('m') })
    const remote = git(bare, 'rev-parse', 'main')
    const { conflicts } = await sync(a)
    const partial = await sync(a, conflicts!.filter((c) => c.path === 'a.heft.json'))
    assert.deepEqual(partial.conflicts?.map((c) => c.path), ['b.heft.json'])
    assert.equal(read(a, 'a.heft.json'), heft('m'))
    assert.equal(git(bare, 'rev-parse', 'main'), remote)
    assertSettled(a, false)
  })

  test('só updatedAt diferente não é conflito', async () => {
    const { a, b } = setup({ 'n.heft.json': heft('base') })
    pushFromPhone(b, { 'n.heft.json': heft('igual', '2026-02-02T00:00:00.000Z') })
    put(a, { 'n.heft.json': heft('igual', '2026-03-03T00:00:00.000Z') })
    assert.deepEqual((await github.checkRemote(a)).conflicts, [])
    assert.equal((await sync(a)).ok, true)
    assertSettled(a)
  })

  test('.md em trechos diferentes é juntado; no mesmo trecho ou binário é conflito', async () => {
    const lines = Array.from({ length: 12 }, (_, i) => `linha ${i}\n`)
    const edit = (i: number, text: string): string => lines.map((l, n) => (n === i ? text : l)).join('')
    const image = (n: number): Buffer => Buffer.from([0x89, 0x50, 0, 0xff, n])
    const { a, b } = setup({ 'junta.md': lines.join(''), 'bate.md': lines.join(''), 'i.png': image(0) })
    pushFromPhone(b, { 'junta.md': edit(10, 'phone é\n'), 'bate.md': edit(5, 'phone\n'), 'i.png': image(1) })
    put(a, { 'junta.md': edit(1, 'mac ã\n'), 'bate.md': edit(5, 'mac\n'), 'i.png': image(2) })
    const { conflicts } = await github.checkRemote(a)
    assert.deepEqual(conflicts.map((c) => c.path).sort(), ['bate.md', 'i.png'])
    assert.equal((await sync(a, conflicts, 'both')).ok, true)
    assertSettled(a)
    assert.equal(read(a, 'junta.md'), edit(10, 'phone é\n').replace('linha 1\n', 'mac ã\n'))
    assert.deepEqual(readFileSync(join(a, 'i.png')), image(1))
    const copy = readdirSync(a).find((name) => name.startsWith('i ('))!
    assert.deepEqual(readFileSync(join(a, copy)), image(2))
  })

  test('envio recusado porque outro aparelho enviou antes: recomeça', async () => {
    const { a, b } = setup({ 'a.md': 'a\n', 'b.md': 'b\n' })
    put(b, { 'b.md': 'phone\n' })
    git(b, 'commit', '-qam', commitMessage(phone))
    // No primeiro push do Mac, o outro aparelho envia no meio do caminho.
    const hook = join(a, '.git/hooks/pre-push')
    mkdirSync(dirname(hook), { recursive: true })
    writeFileSync(hook, `#!/bin/sh\nrm "$0"\nunset GIT_DIR GIT_PREFIX\ngit -C '${b}' push -q origin main\n`)
    chmodSync(hook, 0o755)
    put(a, { 'a.md': 'mac\n' })
    const result = await sync(a)
    assert.equal(existsSync(hook), false)
    assert.equal(result.ok, true, result.message)
    assertSettled(a)
    assert.deepEqual([read(a, 'a.md'), read(a, 'b.md')], ['mac\n', 'phone\n'])
  })

  test('nomes que ocupam o mesmo lugar no disco param o merge sem apagar nada', async () => {
    const { a, b } = setup({ 'x.md': 'x\n' })
    pushFromPhone(b, { 'nota.md': 'phone\n' })
    put(a, { 'Nota.md': 'mac\n' })
    const result = await sync(a)
    assert.equal(result.ok, false)
    assert.match(result.message, /mesmo lugar no disco/)
    assert.equal(read(a, 'Nota.md'), 'mac\n')
    assertSettled(a, false)
  })

  test('remote vazio e branch sem upstream continuam funcionando', async () => {
    const dir = join(temp, 'vazio')
    const a = join(dir, 'mac')
    mkdirSync(a, { recursive: true })
    git(dir, 'init', '-q', '--bare', '-b', 'main', 'bare.git')
    git(a, 'init', '-q', '-b', 'main')
    git(a, 'config', 'user.name', 'Teste')
    git(a, 'config', 'user.email', 'teste@localhost')
    put(a, { 'n.md': 'um\n' })
    assert.deepEqual(await sync(a), { ok: true, message: 'Commit local feito (sem remote)' })
    git(a, 'remote', 'add', 'origin', join(dir, 'bare.git'))
    assert.equal((await sync(a)).ok, true)
    assertSettled(a)
    // remote recriado: a configuração aponta para um branch que não existe mais lá
    rmSync(join(dir, 'bare.git'), { recursive: true })
    git(dir, 'init', '-q', '--bare', '-b', 'main', 'bare.git')
    assert.equal((await sync(a)).ok, true)
    assertSettled(a)
  })

  test('sem conexão, a edição fica em commit', async () => {
    const { bare, a } = setup({ 'n.md': 'um\n' })
    rmSync(bare, { recursive: true })
    put(a, { 'n.md': 'dois\n' })
    assert.equal((await sync(a)).ok, false)
    assert.equal(git(a, 'show', 'HEAD:n.md'), 'dois\n')
    assertSettled(a, false)
  })
})

test('gravar por cima de versão que o editor não viu guarda uma cópia dela', async () => {
  const root = join(temp, 'vault')
  mkdirSync(root)
  put(root, { 'n.md': 'visto' })
  await vault.openVault(root, silent)
  try {
    assert.equal(await vault.writeFile('n.md', 'editado', 'visto'), undefined)
    put(root, { 'n.md': 'baixado do GitHub' })
    const copy = await vault.writeFile('n.md', 'editado 2', 'editado')
    assert.equal(read(root, 'n.md'), 'editado 2')
    assert.equal(read(root, copy as string), 'baixado do GitHub')
  } finally {
    vault.closeVault()
  }
})
