import { spawn } from 'node:child_process'
import { constants } from 'node:fs'
import { access, lstat, readdir, realpath, stat, writeFile } from 'node:fs/promises'
import { delimiter, join, resolve } from 'node:path'
import type { Writable } from 'node:stream'
import { dialog, shell, type BrowserWindow } from 'electron'
import type { GhStatus, GitStatus, RemoteRepo, SyncResult } from '../shared/types'

export type Log = (stream: 'stdout' | 'stderr' | 'info', text: string) => void

type CommandResult = { code: number; stdout: string; stderr: string }
type RunOptions = {
  cwd?: string
  log?: Log
  input?: (line: string, stdin: Writable) => void
  timeoutMs?: number
}

const pathEntries = [...new Set([
  ...(process.env.PATH ?? '').split(delimiter).filter(Boolean),
  '/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', '/bin'
])]
const environment = { ...process.env, PATH: pathEntries.join(delimiter) }
const tokenPattern = /(?:gh[opurs]_|github_pat_)/i
const deviceCodePattern = /\b[A-Z0-9]{4}-[A-Z0-9]{4}\b/
const activeRepos = new Set<string>()

function logLine(log: Log | undefined, stream: Parameters<Log>[0], line: string): void {
  if (!line || tokenPattern.test(line)) return
  log?.(stream, line.replace(/(https?:\/\/)[^/@\s]+@/gi, '$1'))
}

function run(cmd: string, args: string[], { cwd, log, input, timeoutMs }: RunOptions = {}): Promise<CommandResult> {
  return new Promise((resolveResult) => {
    const child = spawn(cmd, args, {
      cwd,
      env: environment,
      stdio: [input ? 'pipe' : 'ignore', 'pipe', 'pipe'],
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
      // O processo pode fechar o pipe antes de consumir o Enter.
    })
    for (const stream of ['stdout', 'stderr'] as const) {
      child[stream]?.setEncoding('utf8').on('data', (chunk: string) => {
        output[stream] += chunk
        const lines = (pending[stream] + chunk).split(/\r\n|[\r\n]/)
        pending[stream] = lines.pop() ?? ''
        for (const line of lines) emit(stream, line)
      })
    }
    const timer = timeoutMs === undefined ? undefined : setTimeout(() => {
      child.kill('SIGKILL')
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

function git(root: string, args: string[], log?: Log): Promise<CommandResult> {
  return run('git', args, { cwd: root, log })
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
      git(root, ['status', '--porcelain']),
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

async function withRepo<T>(root: string, action: (root: string) => Promise<T>): Promise<T> {
  const directory = await realpath(root)
  if (activeRepos.has(directory)) throw new Error('Já existe uma operação Git em andamento neste vault.')
  activeRepos.add(directory)
  try {
    return await action(directory)
  } finally {
    activeRepos.delete(directory)
  }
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

/**
 * True when the current branch tracks a branch that really exists on its remote.
 * A vault whose remote is still empty (or was recreated) keeps `branch.<name>.merge`
 * pointing at a ref the server does not have, and `git pull` then fails with
 * "no such ref was fetched"; in that case we skip the pull and let the push recreate it.
 */
async function hasUpstream(root: string, log: Log): Promise<boolean> {
  const branch = await git(root, ['symbolic-ref', '--quiet', '--short', 'HEAD'])
  if (branch.code !== 0) return false
  const name = branch.stdout.trim()
  const remote = await git(root, ['config', '--get', `branch.${name}.remote`])
  const merge = await git(root, ['config', '--get', `branch.${name}.merge`])
  if (remote.code !== 0 || merge.code !== 0 || !remote.stdout.trim() || !merge.stdout.trim()) return false
  const remoteName = remote.stdout.trim()
  if (remoteName === '.') return false
  const exists = await git(root, ['ls-remote', '--exit-code', remoteName, merge.stdout.trim()])
  if (exists.code === 2) {
    log('info', `O branch ${merge.stdout.trim().replace('refs/heads/', '')} ainda não existe em ${remoteName}; ele será criado no envio.`)
    return false
  }
  // Network or auth errors: keep the pull so its message reaches the log.
  return true
}

export async function sync(root: string, log: Log): Promise<SyncResult> {
  try {
    return await withRepo(root, async (directory) => {
      if (!await isRepoRoot(directory)) return failure('Esta pasta ainda não está no Git. Inicialize o repositório primeiro.')
      const gitDir = await requireIdleGit(directory)
      await ensureIdentity(directory, log)
      await commitChanges(directory, `Heft sync: ${new Date().toISOString()}`, log)
      const remote = await git(directory, ['remote', 'get-url', 'origin'])
      if (remote.code !== 0) return { ok: true, message: 'Commit local feito (sem remote)' }

      if (await hasUpstream(directory, log)) {
        const pull = await git(directory, ['pull', '--rebase', '--autostash'], log)
        if (await rebaseInProgress(gitDir)) {
          const abort = await git(directory, ['rebase', '--abort'], log)
          return abort.code === 0
            ? failure('Houve um conflito com as alterações remotas. O rebase foi cancelado e o commit local foi preservado.')
            : failure('Houve um conflito com as alterações remotas. O Git não conseguiu cancelar o rebase. Consulte o registro da operação.')
        }
        const conflicts = await git(directory, ['diff', '--name-only', '--diff-filter=U'])
        if (conflicts.code !== 0 || conflicts.stdout.trim()) {
          return failure('O Git encontrou conflitos ao restaurar as alterações locais. Resolva os conflitos antes de sincronizar novamente.')
        }
        if (pull.code !== 0) return failure('Não foi possível trazer as alterações remotas. O commit local foi preservado.')
      }
      await checkedGit(directory, ['push', '-u', 'origin', 'HEAD'], log, 'Não foi possível enviar as alterações ao GitHub. O commit local foi preservado.')
      return { ok: true, message: 'Vault sincronizado com o GitHub.' }
    })
  } catch (error) {
    return commandFailure(error, 'Não foi possível sincronizar o vault.')
  }
}
