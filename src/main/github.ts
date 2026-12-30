import { execFile, spawn } from 'node:child_process'
import { constants, existsSync } from 'node:fs'
import { access, copyFile, lstat, mkdtemp, readdir, realpath, rm, stat, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { delimiter, join, resolve } from 'node:path'
import type { Writable } from 'node:stream'
import { promisify } from 'node:util'
import { dialog, shell, type BrowserWindow } from 'electron'
import {
  commitMessage, conflictCopyPath, deviceFromMessage, sameContent, type ConflictInfo, type ConflictResolution
} from '../shared/sync'
import {
  isHeftFile, type GhStatus, type GitStatus, type RemoteCheck, type RemoteRepo, type SyncOptions, type SyncResult
} from '../shared/types'
import { exclusive } from './vault'

export type Log = (stream: 'stdout' | 'stderr' | 'info', text: string) => void

type CommandResult = { code: number; stdout: string; stderr: string }
type RunOptions = {
  cwd?: string
  log?: Log
  input?: (line: string, stdin: Writable) => void
  /** texto entregue de uma vez na entrada padrão */
  stdin?: string
  env?: Record<string, string>
  timeoutMs?: number
}

const pathEntries = [...new Set([
  ...(process.env.PATH ?? '').split(delimiter).filter(Boolean),
  '/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', '/bin'
])]
// Sem terminal para responder: o git falha em vez de esperar usuário e senha.
const environment = { ...process.env, PATH: pathEntries.join(delimiter), GIT_TERMINAL_PROMPT: '0' }
const tokenPattern = /(?:gh[opurs]_|github_pat_)/i
const deviceCodePattern = /\b[A-Z0-9]{4}-[A-Z0-9]{4}\b/
const activeRepos = new Set<string>()
/** checagens em segundo plano: as operações pedidas pelo usuário esperam por elas */
const runningChecks = new Map<string, Promise<unknown>>()

function logLine(log: Log | undefined, stream: Parameters<Log>[0], line: string): void {
  if (!line || tokenPattern.test(line)) return
  log?.(stream, line.replace(/(https?:\/\/)[^/@\s]+@/gi, '$1'))
}

function run(cmd: string, args: string[], { cwd, log, input, stdin, env, timeoutMs }: RunOptions = {}): Promise<CommandResult> {
  return new Promise((resolveResult) => {
    const child = spawn(cmd, args, {
      cwd,
      env: { ...environment, ...env },
      stdio: [input || stdin !== undefined ? 'pipe' : 'ignore', 'pipe', 'pipe'],
      shell: false,
      windowsHide: true
    })
    const output = { stdout: '', stderr: '' }
    const pending = { stdout: '', stderr: '' }
    const emit = (stream: 'stdout' | 'stderr', line: string): void => {
      if (input && child.stdin) input(line, child.stdin)
      logLine(log, stream, line)
    }
    child.stdin?.on('error', () => {
      // O processo pode fechar o pipe antes de consumir a entrada.
    })
    if (stdin !== undefined) child.stdin?.end(stdin)
    for (const stream of ['stdout', 'stderr'] as const) {
      child[stream]?.setEncoding('utf8').on('data', (chunk: string) => {
        output[stream] += chunk
        const lines = (pending[stream] + chunk).split(/\r\n|[\r\n]/)
        pending[stream] = lines.pop() ?? ''
        for (const line of lines) emit(stream, line)
      })
    }
    const timer = timeoutMs === undefined ? undefined : setTimeout(() => {
      // SIGTERM deixa o git apagar os próprios arquivos de trava.
      child.kill('SIGTERM')
      setTimeout(() => child.kill('SIGKILL'), 2000).unref()
      child.stdin?.destroy()
      child.stdout?.destroy()
      child.stderr?.destroy()
      logLine(log, 'info', 'O comando excedeu o tempo limite.')
      resolveResult({ code: 1, ...output })
    }, timeoutMs)
    child.on('error', (error) => {
      output.stderr += `${error.message}\n`
      logLine(log, 'stderr', error.message)
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      for (const stream of ['stdout', 'stderr'] as const) {
        if (pending[stream]) emit(stream, pending[stream])
      }
      resolveResult({ code: code ?? 1, ...output })
    })
  })
}

async function findExecutable(name: string): Promise<string | undefined> {
  for (const directory of pathEntries) {
    const path = resolve(directory, process.platform === 'win32' ? `${name}.exe` : name)
    try {
      await access(path, constants.X_OK)
      if ((await stat(path)).isFile()) return path
    } catch {
      // Continue procurando no PATH.
    }
  }
  return undefined
}

async function inspect(path: string) {
  return lstat(path).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== 'ENOENT') throw error
    return undefined
  })
}

export async function ghStatus(): Promise<GhStatus> {
  const [ghPath, brewPath] = await Promise.all([findExecutable('gh'), findExecutable('brew')])
  const status: GhStatus = { ghInstalled: !!ghPath, brewInstalled: !!brewPath, loggedIn: false }
  if (!ghPath) return status
  status.ghPath = ghPath
  status.loggedIn = (await run(ghPath, ['auth', 'status'])).code === 0
  if (status.loggedIn) {
    const user = await run(ghPath, ['api', 'user', '--jq', '.login'])
    if (user.code === 0 && user.stdout.trim()) status.user = user.stdout.trim()
  }
  return status
}

export async function ghInstall(log: Log): Promise<boolean> {
  const brew = process.platform === 'darwin' ? await findExecutable('brew') : undefined
  if (!brew) {
    log('info', 'Instale o GitHub CLI seguindo as instruções em https://cli.github.com.')
    return false
  }
  return (await run(brew, ['install', 'gh'], { log })).code === 0
}

export async function ghLogin(log: Log, onCode: (code: string) => void): Promise<boolean> {
  const gh = await findExecutable('gh')
  if (!gh) {
    log('info', 'Instale o GitHub CLI para entrar no GitHub.')
    return false
  }
  let codeSent = false
  const login = await run(gh, ['auth', 'login', '--hostname', 'github.com', '--git-protocol', 'https', '--web'], {
    log: (stream, line) => log(stream, line.replace(deviceCodePattern, '[código ocultado]')),
    timeoutMs: 10 * 60 * 1000,
    input: (line, stdin) => {
      const code = line.match(deviceCodePattern)?.[0]
      if (!code || codeSent) return
      codeSent = true
      onCode(code)
      void shell.openExternal('https://github.com/login/device').catch(() => {
        log('info', 'Abra https://github.com/login/device para informar o código.')
      })
      stdin.end('\n')
    }
  })
  if (login.code !== 0) return false
  return (await run(gh, ['auth', 'setup-git'], { log })).code === 0
}

export async function ghListRepos(): Promise<RemoteRepo[]> {
  const result = await run('gh', ['repo', 'list', '--limit', '200', '--json', 'nameWithOwner,description,isPrivate,url'])
  if (result.code !== 0) throw new Error('Não foi possível listar os repositórios do GitHub. Verifique sua conexão e seu login.')
  return JSON.parse(result.stdout) as RemoteRepo[]
}

function validRepoName(name: string): boolean {
  return /^[\w.-]+$/.test(name) && !name.startsWith('-') && name !== '.' && name !== '..'
}

function validOwner(owner: string): boolean {
  return /^[a-z\d][a-z\d-]*$/i.test(owner)
}

/** Pergunta a pasta-destino, clona o repo e devolve o caminho absoluto do clone. */
export async function ghCloneDialog(win: BrowserWindow | null, nwo: string, log: Log): Promise<string | null> {
  const [owner, name, extra] = nwo.split('/')
  if (extra !== undefined || !name || !validOwner(owner) || !validRepoName(name)) {
    throw new Error('Informe o repositório no formato proprietário/nome.')
  }
  const options: Electron.OpenDialogOptions = { title: 'Escolha onde clonar o repositório', properties: ['openDirectory', 'createDirectory'] }
  const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options)
  if (result.canceled || !result.filePaths[0]) return null
  const parent = resolve(result.filePaths[0])
  const destination = join(parent, name)
  const entry = await inspect(destination)
  if (entry && (!entry.isDirectory() || (await readdir(destination)).length > 0)) {
    throw new Error('O destino já existe e precisa ser uma pasta vazia.')
  }
  const clone = await run('gh', ['repo', 'clone', nwo, destination], { cwd: parent, log })
  if (clone.code !== 0) throw new Error('Não foi possível clonar o repositório do GitHub.')
  return destination
}

function git(root: string, args: string[], log?: Log, options?: RunOptions): Promise<CommandResult> {
  return run('git', args, { ...options, cwd: root, log })
}

async function isRepoRoot(root: string): Promise<boolean> {
  const result = await git(root, ['rev-parse', '--show-toplevel'])
  if (result.code !== 0) return false
  return await realpath(result.stdout.replace(/\r?\n$/, '')) === await realpath(root)
}

export async function gitStatus(root: string): Promise<GitStatus> {
  const neutral: GitStatus = { isRepo: false, hasRemote: false, dirty: 0, ahead: 0, behind: 0 }
  try {
    if (!await isRepoRoot(root)) return neutral
    const [remote, branch, status, counts] = await Promise.all([
      git(root, ['remote', 'get-url', 'origin']),
      git(root, ['symbolic-ref', '--quiet', '--short', 'HEAD']),
      git(root, ['--no-optional-locks', 'status', '--porcelain']),
      git(root, ['rev-list', '--left-right', '--count', 'HEAD...@{u}'])
    ])
    const [ahead, behind] = counts.code === 0 ? counts.stdout.trim().split(/\s+/).map(Number) : []
    return {
      isRepo: true,
      hasRemote: remote.code === 0,
      remoteUrl: remote.code === 0 ? remote.stdout.trim() : undefined,
      branch: branch.code === 0 ? branch.stdout.trim() : undefined,
      dirty: status.code === 0 ? status.stdout.split('\n').filter(Boolean).length : 0,
      ahead: ahead || 0,
      behind: behind || 0
    }
  } catch {
    return neutral
  }
}

async function checkedGit(root: string, args: string[], log: Log, error: string): Promise<void> {
  if ((await git(root, args, log)).code !== 0) throw new Error(error)
}

async function withRepo<T>(root: string, action: (root: string) => Promise<T>, background = false): Promise<T> {
  const directory = await realpath(root)
  while (!background && runningChecks.has(directory)) await runningChecks.get(directory)
  if (activeRepos.has(directory)) throw new Error('Já existe uma operação Git em andamento neste vault.')
  activeRepos.add(directory)
  const running = action(directory).finally(() => {
    activeRepos.delete(directory)
    if (background) runningChecks.delete(directory)
  })
  if (background) runningChecks.set(directory, running.catch(() => undefined))
  return running
}

async function ensureIdentity(root: string, log: Log): Promise<void> {
  const [name, email] = await Promise.all([
    git(root, ['config', '--get', 'user.name']),
    git(root, ['config', '--get', 'user.email'])
  ])
  if (name.stdout.trim() && email.stdout.trim()) return

  let identity = { name: 'Apartt Heft', email: 'heft@localhost' }
  const gh = await findExecutable('gh')
  if (gh) {
    const result = await run(gh, ['api', 'user', '--jq', '{id, login}'], { cwd: root })
    if (result.code === 0) {
      let user: { id?: number; login?: string } | null = null
      try {
        user = JSON.parse(result.stdout)
      } catch {
        // A identidade local também funciona se a resposta do GitHub for inválida.
      }
      if (typeof user?.id === 'number' && typeof user.login === 'string' && user.login) {
        identity = { name: user.login, email: `${user.id}+${user.login}@users.noreply.github.com` }
      }
    }
  }
  if (!name.stdout.trim()) {
    await checkedGit(root, ['config', '--local', 'user.name', identity.name], log, 'Não foi possível definir o nome do autor no Git.')
  }
  if (!email.stdout.trim()) {
    await checkedGit(root, ['config', '--local', 'user.email', identity.email], log, 'Não foi possível definir o e-mail do autor no Git.')
  }
}

async function rebaseInProgress(gitDir: string): Promise<boolean> {
  return !!(await inspect(join(gitDir, 'rebase-merge')) || await inspect(join(gitDir, 'rebase-apply')))
}

async function requireIdleGit(root: string): Promise<string> {
  const directory = await git(root, ['rev-parse', '--absolute-git-dir'])
  if (directory.code !== 0) throw new Error('Não foi possível localizar os dados do Git.')
  const gitDir = directory.stdout.replace(/\r?\n$/, '')
  if (await rebaseInProgress(gitDir) || await inspect(join(gitDir, 'MERGE_HEAD')) ||
      await inspect(join(gitDir, 'CHERRY_PICK_HEAD')) || await inspect(join(gitDir, 'REVERT_HEAD')) ||
      await inspect(join(gitDir, 'sequencer'))) {
    throw new Error('Conclua a operação Git em andamento antes de continuar.')
  }
  return gitDir
}

async function commitChanges(root: string, message: string, log: Log): Promise<void> {
  await checkedGit(root, ['add', '-A'], log, 'Não foi possível preparar as alterações do vault para o commit.')
  const changes = await git(root, ['diff', '--cached', '--quiet'])
  if (changes.code === 0) return
  if (changes.code !== 1) throw new Error('Não foi possível verificar as alterações preparadas para o commit.')
  await checkedGit(root, ['commit', '-m', message], log, 'Não foi possível criar o commit do vault.')
}

async function initialize(root: string, log: Log): Promise<void> {
  if (!await isRepoRoot(root)) {
    await checkedGit(root, ['init', '-b', 'main'], log, 'Não foi possível inicializar o Git neste vault.')
  }
  await requireIdleGit(root)
  await writeFile(join(root, '.gitignore'), '.DS_Store\n', { flag: 'wx' }).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== 'EEXIST') throw error
  })
  await ensureIdentity(root, log)
  if ((await git(root, ['rev-parse', '--verify', 'HEAD'])).code !== 0) {
    await commitChanges(root, 'Commit inicial do Apartt Heft', log)
  }
}

export async function gitInit(root: string, log: Log): Promise<void> {
  await withRepo(root, (directory) => initialize(directory, log))
}

function failure(message: string): SyncResult {
  return { ok: false, message }
}

function commandFailure(error: unknown, fallback: string): SyncResult {
  if (error instanceof Error && !('code' in error)) return failure(error.message)
  return failure(fallback)
}

export async function ghCreateRepo(root: string, name: string, isPrivate: boolean, log: Log): Promise<SyncResult> {
  const parts = name.split('/')
  if (!validRepoName(parts[parts.length - 1]) || parts.length > 2 || (parts.length === 2 && !validOwner(parts[0]))) {
    return failure('Informe um nome válido para o repositório.')
  }
  try {
    return await withRepo(root, async (directory) => {
      await initialize(directory, log)
      const result = await run('gh', [
        'repo', 'create', name, isPrivate ? '--private' : '--public', '--source', directory, '--remote', 'origin', '--push'
      ], { cwd: directory, log })
      return result.code === 0
        ? { ok: true, message: 'Repositório publicado no GitHub.' }
        : failure('Não foi possível publicar o repositório no GitHub. Consulte o registro da operação.')
    })
  } catch (error) {
    return commandFailure(error, 'Não foi possível preparar o vault para publicação no GitHub.')
  }
}

interface Tracking {
  remote: string
  merge: string
}

/** Remote e branch que o branch atual acompanha, segundo a configuração local. */
async function trackedBranch(root: string): Promise<Tracking | null> {
  const branch = await git(root, ['symbolic-ref', '--quiet', '--short', 'HEAD'])
  if (branch.code !== 0) return null
  const name = branch.stdout.trim()
  const remote = await git(root, ['config', '--get', `branch.${name}.remote`])
  const merge = await git(root, ['config', '--get', `branch.${name}.merge`])
  const tracking = { remote: remote.stdout.trim(), merge: merge.stdout.trim() }
  return tracking.remote && tracking.merge && tracking.remote !== '.' ? tracking : null
}

/**
 * The tracked branch, only when it really exists on its remote.
 * A vault whose remote is still empty (or was recreated) keeps `branch.<name>.merge`
 * pointing at a ref the server does not have, and fetching it fails with
 * "couldn't find remote ref"; in that case we skip the merge and let the push recreate it.
 */
async function existingUpstream(root: string, log: Log): Promise<Tracking | null> {
  const tracking = await trackedBranch(root)
  if (!tracking) return null
  const exists = await git(root, ['ls-remote', '--exit-code', tracking.remote, tracking.merge])
  if (exists.code === 2) {
    log('info', `O branch ${tracking.merge.replace('refs/heads/', '')} ainda não existe em ${tracking.remote}; ele será criado no envio.`)
    return null
  }
  // Network or auth errors: keep the fetch so its message reaches the log.
  return tracking
}

async function fetchBranch(root: string, { remote, merge }: Tracking, log?: Log, options?: RunOptions): Promise<boolean> {
  return (await git(root, ['-c', 'gc.auto=0', 'fetch', '--no-recurse-submodules', remote, merge], log, options)).code === 0
}

async function revision(root: string, name: string): Promise<string | null> {
  const result = await git(root, ['rev-parse', '--verify', '--quiet', `${name}^{commit}`])
  return result.code === 0 ? result.stdout.trim() : null
}

async function isAncestor(root: string, ancestor: string, commit: string): Promise<boolean> {
  return (await git(root, ['merge-base', '--is-ancestor', ancestor, commit])).code === 0
}

async function requireMergedIndex(root: string): Promise<void> {
  const unmerged = await git(root, ['ls-files', '--unmerged', '-z'])
  if (unmerged.code !== 0 || unmerged.stdout) {
    throw new Error('Há conflitos do Git não resolvidos neste vault. Resolva os conflitos antes de sincronizar novamente.')
  }
}

/**
 * Avança o branch até `commit`. O git recusa se isso fosse sobrescrever alteração não commitada
 * ou arquivo não versionado (inclusive ignorado), e nenhum merge fica em andamento.
 */
async function fastForward(root: string, commit: string, log?: Log): Promise<boolean> {
  const args = ['-c', 'merge.autoStash=false', 'merge', '--ff-only', '--no-overwrite-ignore', commit]
  return exclusive(async () => (await git(root, args, log)).code === 0)
}

// ---- merge por arquivo, montado fora da pasta do vault ----

interface Entry {
  mode: string
  sha: string
}

interface FileConflict {
  path: string
  ours: Entry | null
  theirs: Entry | null
}

interface MergePlan {
  /** o que muda na árvore local ao trazer a remota; `null` = apagar */
  updates: Map<string, Entry | null>
  conflicts: FileConflict[]
}

const EMPTY_TREE = '4b825dc642cb6eb9a060e54bf8d69288fbee4904'
const execFileAsync = promisify(execFile)

async function gitOutput(root: string, args: string[], options?: RunOptions): Promise<string> {
  const result = await git(root, args, undefined, options)
  if (result.code !== 0) throw new Error('Não foi possível comparar o vault com o GitHub.')
  return result.stdout
}

async function readBlob(root: string, sha: string): Promise<Buffer> {
  const { stdout } = await execFileAsync('git', ['cat-file', 'blob', sha], {
    cwd: root, env: environment, encoding: 'buffer', maxBuffer: Infinity
  })
  return stdout
}

async function withTempDir<T>(action: (directory: string) => Promise<T>): Promise<T> {
  const directory = await mkdtemp(join(tmpdir(), 'heft-git-'))
  try {
    return await action(directory)
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
}

async function changedFiles(root: string, from: string, to: string): Promise<Map<string, { before: Entry | null; after: Entry | null }>> {
  const raw = await gitOutput(root, ['diff-tree', '-r', '-z', '--no-renames', '--no-abbrev', from, to])
  const fields = raw.split('\0')
  const files = new Map<string, { before: Entry | null; after: Entry | null }>()
  for (let i = 0; i + 1 < fields.length; i += 2) {
    const [oldMode, newMode, oldSha, newSha] = fields[i].slice(1).split(' ')
    const path = fields[i + 1]
    if (path.includes('\uFFFD')) throw new Error('Há um arquivo com nome inválido (fora de UTF-8). Renomeie-o e sincronize de novo.')
    files.set(path, {
      before: oldMode === '000000' ? null : { mode: oldMode, sha: oldSha },
      after: newMode === '000000' ? null : { mode: newMode, sha: newSha }
    })
  }
  return files
}

/** Árvore com tudo que está na pasta agora (não commitado, novo e apagado), sem tocar no índice real. */
async function snapshotTree(root: string): Promise<string> {
  return withTempDir(async (temp) => {
    const env = { GIT_INDEX_FILE: join(temp, 'index') }
    const index = resolve(root, (await gitOutput(root, ['rev-parse', '--git-path', 'index'])).replace(/\r?\n$/, ''))
    const info = await inspect(index)
    if (info) {
      await copyFile(index, env.GIT_INDEX_FILE)
      // A data original importa: com ela o git relê arquivos gravados no mesmo segundo que o índice.
      await utimes(env.GIT_INDEX_FILE, info.atime, Math.floor(info.mtimeMs / 1000))
    }
    await gitOutput(root, ['add', '-A'], { env })
    return (await gitOutput(root, ['write-tree'], { env })).trim()
  })
}

const isRegular = (entry: Entry | null): entry is Entry => !!entry && entry.mode.startsWith('100')

/** Junta as duas edições linha a linha, como o git faria; `null` = trechos em conflito ou binário. */
async function mergeText(root: string, base: Entry, ours: Entry, theirs: Entry): Promise<string | null> {
  return withTempDir(async (temp) => {
    const files = await Promise.all([ours, base, theirs].map(async ({ sha }, i) => {
      const file = join(temp, String(i))
      await writeFile(file, await readBlob(root, sha))
      return file
    }))
    // O resultado é gravado no primeiro arquivo.
    if ((await git(root, ['merge-file', '--quiet', ...files])).code !== 0) return null
    return (await gitOutput(root, ['hash-object', '-w', '--no-filters', files[0]])).trim()
  })
}

/** Compara os dois lados com a base comum. `ours` pode ser commit ou árvore; `head` localiza a base. */
async function planMerge(root: string, ours: string, theirs: string, head: string): Promise<MergePlan> {
  const found = await git(root, ['merge-base', head, theirs])
  if (found.code > 1) throw new Error('Não foi possível comparar o vault com o GitHub.')
  const base = found.stdout.trim() || EMPTY_TREE
  const [local, remote] = await Promise.all([changedFiles(root, base, ours), changedFiles(root, base, theirs)])
  const plan: MergePlan = { updates: new Map(), conflicts: [] }
  for (const [path, { before, after: b }] of remote) {
    const mine = local.get(path)
    if (!mine) {
      plan.updates.set(path, b)
      continue
    }
    const a = mine.after
    if (!a && !b) continue
    if (isRegular(a) && isRegular(b)) {
      const mode = a.mode === before?.mode ? b.mode : a.mode
      if (a.sha === b.sha) {
        plan.updates.set(path, { mode, sha: a.sha })
        continue
      }
      if (isHeftFile(path)) {
        const [x, y] = await Promise.all([readBlob(root, a.sha), readBlob(root, b.sha)])
        if (sameContent(path, x.toString('utf8'), y.toString('utf8'))) continue
      } else if (isRegular(before)) {
        const sha = await mergeText(root, before, a, b)
        if (sha) {
          plan.updates.set(path, { mode, sha })
          continue
        }
      }
    } else if (a?.mode === b?.mode && a?.sha === b?.sha) continue
    plan.conflicts.push({ path, ours: a, theirs: b })
  }
  return plan
}

async function describeConflicts(root: string, conflicts: FileConflict[], remote: string): Promise<ConflictInfo[]> {
  const described: ConflictInfo[] = []
  for (const { path, ours, theirs } of conflicts) {
    const info: ConflictInfo = { path, remoteSha: theirs?.sha ?? null, localDeleted: !ours }
    const last = await git(root, [
      '--literal-pathspecs', '-c', 'log.showSignature=false', 'log', '-1', '--format=%cI%n%B', remote, '--', path
    ])
    if (last.code === 0 && last.stdout) {
      const end = last.stdout.indexOf('\n')
      const at = new Date(last.stdout.slice(0, end))
      if (!Number.isNaN(at.getTime())) info.remoteAt = at.toISOString()
      const device = deviceFromMessage(last.stdout.slice(end + 1))
      if (device) info.remoteDevice = device
    }
    described.push(info)
  }
  return described
}

/** Mesmo nome para o macOS e o Windows, que não diferenciam maiúsculas nem a forma do acento. */
const foldPath = (path: string): string => path.normalize('NFC').toLowerCase()

function parentsOf(path: string): string[] {
  const parts = path.split('/')
  return parts.slice(1).map((_, i) => parts.slice(0, i + 1).join('/'))
}

/** Dois caminhos que ocupariam o mesmo lugar no disco: um apagaria o outro, então o merge não segue. */
function requireNoCollision(files: Set<string>, updates: Map<string, Entry | null>): void {
  const final = new Set(files)
  for (const [path, entry] of updates) {
    if (entry) final.add(path)
    else final.delete(path)
  }
  const byFold = new Map<string, string>()
  const directories = new Map<string, string>()
  for (const path of final) {
    // O arquivo local fica com a vaga: quem chega é que é comparado abaixo.
    if (files.has(path) || !byFold.has(foldPath(path))) byFold.set(foldPath(path), path)
    for (const parent of parentsOf(path)) directories.set(foldPath(parent), path)
  }
  for (const [path, entry] of updates) {
    if (!entry || files.has(path)) continue
    const same = byFold.get(foldPath(path))
    const other = (same !== path ? same : undefined) ?? directories.get(foldPath(path)) ??
      parentsOf(path).map((parent) => byFold.get(foldPath(parent))).find(Boolean)
    if (other) throw new Error(`"${path}" (GitHub) e "${other}" ocupam o mesmo lugar no disco. Renomeie um deles e sincronize de novo.`)
  }
}

/** Aplica as escolhas ao plano. Devolve os conflitos que ainda dependem do usuário. */
function applyResolutions(
  root: string, plan: MergePlan, files: Set<string>, { device, resolutions = [] }: SyncOptions
): { pending: FileConflict[]; copies: string[] } {
  const chosen = new Map<string, ConflictResolution>(resolutions.map((r) => [r.path, r]))
  const taken = new Set([...files, ...plan.updates.keys(), ...plan.conflicts.map((c) => c.path)].map(foldPath))
  const pending: FileConflict[] = []
  const copies: string[] = []
  for (const conflict of plan.conflicts) {
    const { path, ours, theirs } = conflict
    const resolution = chosen.get(path)
    // A escolha vale só para a versão remota que o usuário viu.
    if (!resolution || resolution.remoteSha !== (theirs?.sha ?? null)) {
      pending.push(conflict)
      continue
    }
    if (resolution.choice === 'mine' || (resolution.choice === 'both' && !theirs)) continue
    plan.updates.set(path, theirs)
    if (resolution.choice === 'both' && ours) {
      const copy = conflictCopyPath(path, device.name, new Date(), (p) => taken.has(foldPath(p)) || existsSync(join(root, p)))
      taken.add(foldPath(copy))
      plan.updates.set(copy, ours)
      copies.push(copy)
    }
  }
  return { pending, copies }
}

type Integration =
  | { kind: 'done'; copies: string[] }
  | { kind: 'conflicts'; conflicts: ConflictInfo[] }
  /** o git recusou trocar os arquivos (algum mudou nesse meio-tempo); nada foi alterado */
  | { kind: 'refused' }

/**
 * Traz o upstream para o branch local. O commit de merge é montado num índice temporário e só
 * depois o branch avança até ele: a pasta nunca fica com um merge pela metade.
 */
async function integrate(root: string, options: SyncOptions, log: Log): Promise<Integration> {
  const [head, remote] = await Promise.all([revision(root, 'HEAD'), revision(root, '@{u}')])
  if (!head || !remote) throw new Error('Não foi possível localizar as alterações remotas. O commit local foi preservado.')
  if (await isAncestor(root, remote, head)) return { kind: 'done', copies: [] }
  if (await isAncestor(root, head, remote)) {
    return await fastForward(root, remote, log) ? { kind: 'done', copies: [] } : { kind: 'refused' }
  }

  const plan = await planMerge(root, head, remote, head)
  const files = new Set((await gitOutput(root, ['ls-tree', '-r', '-z', '--name-only', head])).split('\0').filter(Boolean))
  const { pending, copies } = applyResolutions(root, plan, files, options)
  if (pending.length > 0) return { kind: 'conflicts', conflicts: await describeConflicts(root, pending, remote) }
  requireNoCollision(files, plan.updates)

  const merge = await withTempDir(async (temp) => {
    const env = { GIT_INDEX_FILE: join(temp, 'index') }
    await gitOutput(root, ['read-tree', head], { env })
    // Exclusões primeiro: uma pasta pode dar lugar a um arquivo com o mesmo nome.
    const lines = [...plan.updates]
      .sort(([, a], [, b]) => Number(!!a) - Number(!!b))
      .map(([path, entry]) => `${entry?.mode ?? '0'} ${entry?.sha ?? '0'.repeat(head.length)}\t${path}\0`)
    await gitOutput(root, ['update-index', '-z', '--index-info'], { env, stdin: lines.join('') })
    const tree = (await gitOutput(root, ['write-tree'], { env })).trim()
    return (await gitOutput(root, ['commit-tree', tree, '-p', head, '-p', remote], { stdin: commitMessage(options.device) })).trim()
  })
  return await fastForward(root, merge, log) ? { kind: 'done', copies } : { kind: 'refused' }
}

const CHECK_TIMEOUT_MS = 15_000

/** Checa o GitHub em segundo plano. Nunca cria commit nem envia; só baixa quando não há nada local a perder. */
export async function checkRemote(root: string): Promise<RemoteCheck> {
  const unavailable = (message?: string): RemoteCheck => ({ ok: false, message, updated: false, conflicts: [] })
  try {
    return await withRepo(root, async (directory) => {
      if (!await isRepoRoot(directory)) return unavailable()
      await requireIdleGit(directory)
      await requireMergedIndex(directory)
      const tracking = await trackedBranch(directory)
      if (!tracking) return unavailable()
      const fetched = await fetchBranch(directory, tracking, undefined, {
        timeoutMs: CHECK_TIMEOUT_MS, env: { GCM_INTERACTIVE: 'never' }
      })
      if (!fetched) return unavailable('Não foi possível consultar o GitHub.')
      const [head, remote] = await Promise.all([revision(directory, 'HEAD'), revision(directory, '@{u}')])
      if (!head || !remote) return unavailable()
      if (await isAncestor(directory, remote, head)) return { ok: true, updated: false, conflicts: [] }

      const status = await git(directory, ['--no-optional-locks', 'status', '--porcelain', '-z', '--untracked-files=normal'])
      if (status.code === 0 && !status.stdout && await isAncestor(directory, head, remote)) {
        return { ok: true, updated: await fastForward(directory, remote), conflicts: [] }
      }
      const plan = await planMerge(directory, await snapshotTree(directory), remote, head)
      return { ok: true, updated: false, conflicts: await describeConflicts(directory, plan.conflicts, remote) }
    }, true)
  } catch (error) {
    return unavailable(commandFailure(error, 'Não foi possível consultar o GitHub.').message)
  }
}

const MAX_ATTEMPTS = 3

export async function sync(root: string, options: SyncOptions, log: Log): Promise<SyncResult> {
  try {
    return await withRepo(root, async (directory) => {
      if (!await isRepoRoot(directory)) return failure('Esta pasta ainda não está no Git. Inicialize o repositório primeiro.')
      await requireIdleGit(directory)
      await requireMergedIndex(directory)
      await ensureIdentity(directory, log)
      const commit = (): Promise<void> => commitChanges(directory, commitMessage(options.device), log)
      await commit()
      const remote = await git(directory, ['remote', 'get-url', 'origin'])
      if (remote.code !== 0) return { ok: true, message: 'Commit local feito (sem remote)' }

      const pullFailed = 'Não foi possível trazer as alterações remotas. O commit local foi preservado.'
      const upstream = await existingUpstream(directory, log)
      if (upstream && !await fetchBranch(directory, upstream, log)) return failure(pullFailed)

      const copies: string[] = []
      for (let attempt = 1; ; attempt++) {
        if (upstream) {
          const result = await integrate(directory, options, log)
          if (result.kind === 'conflicts') {
            const { conflicts } = result
            return {
              ok: false,
              message: conflicts.length === 1
                ? '1 arquivo mudou aqui e no GitHub. Escolha qual versão manter.'
                : `${conflicts.length} arquivos mudaram aqui e no GitHub. Escolha quais versões manter.`,
              conflicts
            }
          }
          if (result.kind === 'refused') {
            if (attempt === MAX_ATTEMPTS) return failure(pullFailed)
            await commit()
            continue
          }
          copies.push(...result.copies)
        }
        if ((await git(directory, ['push', '-u', 'origin', 'HEAD'], log)).code === 0) {
          const kept = copies.length > 0 ? ` A versão deste aparelho ficou em ${copies.map((c) => `"${c}"`).join(', ')}.` : ''
          return { ok: true, message: `Vault sincronizado com o GitHub.${kept}` }
        }
        // Só vale tentar de novo se o envio falhou porque outro aparelho enviou antes.
        const moved = upstream && attempt < MAX_ATTEMPTS && await fetchBranch(directory, upstream, log) &&
          !await isAncestor(directory, '@{u}', 'HEAD')
        if (!moved) return failure('Não foi possível enviar as alterações ao GitHub. O commit local foi preservado.')
        await commit()
      }
    })
  } catch (error) {
    return commandFailure(error, 'Não foi possível sincronizar o vault.')
  }
}
