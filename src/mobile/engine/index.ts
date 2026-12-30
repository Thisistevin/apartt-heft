import {
  cleanDeviceName, commitMessage, conflictCopyPath, decide, sameContent,
  type ConflictInfo, type ConflictResolution, type Device
} from '@shared/sync'
import { cryptoId } from '@shared/types'
import { blobSha, checkPath, checkRepository, isVaultPath, makeTree } from './files'
import { createGithub, type RemoteFile, type RemoteTree } from './github'
import { enableAutoSync } from './lifecycle'
import { createIndexedDBStore, type CachedFile, type Session, type Store, type StoreChange } from './store'
import { EngineError, type EngineState, type MobileEngine, type MobileVault } from './types'

export * from './types'
export { createIndexedDBStore, createMemoryStore, type Store } from './store'

export interface EngineOptions {
  fetch?: typeof fetch
  store?: Store
  apiBase?: string
  now?: () => Date
  autoSync?: boolean
}

type Github = ReturnType<typeof createGithub>

interface Choice {
  before: CachedFile
  after: CachedFile
  copy?: CachedFile
}

const defaultDevice = 'iPhone'
const missingFile = () => new EngineError('not-found', 'Arquivo não encontrado.')
const needsSync = (file: CachedFile) => file.localSha !== file.baseSha

function emptyFile(path: string): CachedFile {
  return { path, baseSha: null, localSha: null, text: null, mode: '100644' }
}

function queue() {
  let tail = Promise.resolve()
  return function run<T>(operation: () => T | Promise<T>): Promise<T> {
    const result = tail.then(operation)
    tail = result.then(() => {}, () => {})
    return result
  }
}

async function forEachLimited<T>(items: T[], work: (item: T) => Promise<void>): Promise<void> {
  const iterator = items.values()
  let failed = false
  const workers = Array.from({ length: Math.min(items.length, 6) }, async () => {
    try {
      for (const item of iterator) {
        if (failed) break
        await work(item)
      }
    } catch (error) {
      failed = true
      throw error
    }
  })
  for (const result of await Promise.allSettled(workers)) {
    if (result.status === 'rejected') throw result.reason
  }
}

function ensureWritable(remote: RemoteTree, path: string): void {
  let blocked = remote.entries.has(path) && !remote.files.has(path)
  for (let end = path.lastIndexOf('/'); end >= 0; end = path.lastIndexOf('/', end - 1)) {
    const parent = remote.entries.get(path.slice(0, end))
    if (parent && parent.type !== 'tree') blocked = true
  }
  if (blocked) throw new EngineError('other', 'Um caminho do vault está ocupado por outro item no GitHub.')
}

export function createEngine(options: EngineOptions = {}): MobileEngine {
  const fetcher = options.fetch ?? ((...args: Parameters<typeof fetch>) => globalThis.fetch(...args))
  const store = options.store ?? createIndexedDBStore()
  const now = options.now ?? (() => new Date())
  const mutate = queue()
  const network = queue()
  const files = new Map<string, CachedFile>()
  const listeners = new Set<(state: EngineState) => void>()
  const fileListeners = new Set<(paths: string[]) => void>()
  let session: Session | undefined
  let vault: MobileVault | undefined
  let device: Device = { id: cryptoId(), name: defaultDevice }
  let status: EngineState = { phase: 'idle', pending: 0, conflicts: [] }
  let inFlight: Promise<EngineState> | undefined
  let automaticQueued = false
  let auto: ReturnType<typeof enableAutoSync> | undefined
  let initialized = false
  let edits = 0
  let editedDuringSync: Set<string> | undefined

  function state(): EngineState {
    return { ...status, conflicts: status.conflicts.map((conflict) => ({ ...conflict })) }
  }

  function update(next: Partial<EngineState> = {}): void {
    status = { ...status, ...next, pending: [...files.values()].filter(needsSync).length }
    for (const listener of listeners) {
      try { listener(state()) } catch { /* A interface não interrompe a gravação. */ }
    }
  }

  function changed(paths: string[]): void {
    if (!paths.length) return
    for (const listener of fileListeners) {
      try { listener([...paths]) } catch { /* A interface não interrompe o sync. */ }
    }
  }

  async function save(change: StoreChange): Promise<void> {
    try {
      await store.save(change)
    } catch {
      throw new EngineError('storage', 'Não foi possível gravar no cache local.')
    }
    if (change.clear || change.replaceFiles) files.clear()
    for (const path of change.dropFiles ?? []) files.delete(path)
    for (const file of change.files ?? []) files.set(file.path, file)
  }

  function github(token = session?.token): Github {
    if (!token) throw new EngineError('auth', 'Conecte sua conta do GitHub.')
    return createGithub(fetcher, options.apiBase ?? 'https://api.github.com', token)
  }

  function requireVault(): void {
    if (!vault) throw new EngineError('not-found', 'Abra um vault primeiro.')
  }

  function refuseSwitch(): void {
    if (status.pending) throw new EngineError('other', 'Sincronize as alterações antes de trocar de vault.')
  }

  function read(path: string): CachedFile {
    const file = files.get(path)
    if (!file || file.text === null) throw missingFile()
    return file
  }

  function checkLocalDestination(path: string, except?: string): void {
    for (const file of files.values()) {
      if (file.text === null || file.path === except) continue
      if (file.path.startsWith(path + '/') || path.startsWith(file.path + '/')) {
        throw new EngineError('other', 'O caminho está ocupado por outro arquivo do vault.')
      }
    }
  }

  async function localChange(...updated: CachedFile[]): Promise<void> {
    await save({ files: updated })
    edits++
    for (const file of updated) editedDuringSync?.add(file.path)
    const conflicts = status.conflicts.map((conflict) => ({
      ...conflict,
      localDeleted: files.get(conflict.path)?.text == null
    }))
    update({ conflicts })
    auto?.written()
  }

  function autoSync(): void {
    if (!vault || !session) return
    if (inFlight) automaticQueued = true
    else void sync()
  }

  async function download(
    api: Github, current: MobileVault, remote: RemoteTree, useCache: boolean, selectedPath?: string
  ): Promise<Map<string, string>> {
    const texts = new Map<string, string>()
    const needed = new Set<string>()
    for (const entry of remote.files.values()) {
      const file = useCache ? files.get(entry.path) : undefined
      if (file?.baseSha === entry.sha && entry.path !== selectedPath) continue
      if (file?.localSha === entry.sha && file.text !== null) texts.set(entry.sha, file.text)
      else needed.add(entry.sha)
    }
    await forEachLimited([...needed].filter((sha) => !texts.has(sha)), async (sha) => {
      texts.set(sha, await api.blob(current, sha))
    })
    return texts
  }

  function remoteVersion(file: CachedFile, entry: RemoteFile | undefined, texts: Map<string, string>): CachedFile {
    if (!entry) return { ...file, baseSha: null, localSha: null, text: null }
    const text = file.localSha === entry.sha ? file.text : texts.get(entry.sha)
    if (text == null) throw new EngineError('other', 'O GitHub omitiu o conteúdo de um arquivo.')
    return { ...file, baseSha: entry.sha, localSha: entry.sha, text, mode: entry.mode }
  }

  function didChange(before: CachedFile, after: CachedFile): boolean {
    if (before.text === null || after.text === null) return before.text !== after.text
    return !sameContent(before.path, before.text, after.text)
  }

  async function prepare(
    remote: RemoteTree,
    texts: Map<string, string>,
    resolution?: ConflictResolution,
    original?: CachedFile
  ): Promise<{ pending: CachedFile[]; conflicts: ConflictInfo[]; choice?: Choice; paths: string[] }> {
    const updated: CachedFile[] = []
    const dropFiles: string[] = []
    const pending: CachedFile[] = []
    const conflicts: ConflictInfo[] = []
    const paths: string[] = []
    let choice: Choice | undefined
    const allPaths = new Set([...files.keys(), ...remote.files.keys()])
    if (resolution && original) allPaths.add(resolution.path)
    for (const path of allPaths) {
      const file = files.get(path) ?? emptyFile(path)
      const entry = remote.files.get(path)
      const remoteSha = entry?.sha ?? null
      const decision = decide(file.baseSha, file.localSha, remoteSha)
      if (resolution?.path === path && original) {
        if (remoteSha !== resolution.remoteSha || file.localSha !== original.localSha || file.mode !== original.mode) {
          conflicts.push({ path, remoteSha, localDeleted: file.text === null })
          continue
        }
        let selection = resolution.choice
        if (selection === 'both' && !entry) selection = 'mine'
        if (selection === 'both' && file.text === null) selection = 'theirs'
        if (selection === 'mine') {
          const after = { ...file, baseSha: remoteSha, mode: entry?.mode ?? file.mode }
          choice = { before: file, after }
          if (needsSync(after)) pending.push(after)
        } else {
          const after = remoteVersion(file, entry, texts)
          choice = { before: file, after }
          if (selection === 'both') {
            const taken = new Set([
              ...Array.from(files.keys(), (item) => item.toLowerCase()),
              ...Array.from(remote.entries.keys(), (item) => item.toLowerCase())
            ])
            const copy = { ...file, path: conflictCopyPath(path, device.name, now(), (item) => taken.has(item.toLowerCase())), baseSha: null }
            choice.copy = copy
            pending.push(copy)
          }
        }
        continue
      }

      if (decision === 'push') {
        pending.push({ ...file, mode: entry?.mode ?? file.mode })
        continue
      }
      if (decision === 'same') {
        if (file.text === null) dropFiles.push(path)
        else if (entry && file.mode !== entry.mode) updated.push({ ...file, mode: entry.mode })
        continue
      }
      // Um usuário pode voltar ao texto base enquanto a outra versão está sendo baixada.
      if (decision === 'pull' && editedDuringSync?.has(path)) continue

      const after = remoteVersion(file, entry, texts)
      if (decision === 'conflict' &&
          (file.text === null || after.text === null || !sameContent(path, file.text, after.text))) {
        conflicts.push({ path, remoteSha, localDeleted: file.text === null })
        continue
      }
      if (after.text === null) dropFiles.push(path)
      else updated.push(after)
      if (didChange(file, after)) paths.push(path)
    }
    if (updated.length || dropFiles.length) await save({ files: updated, dropFiles })
    return { pending, conflicts, choice, paths }
  }

  async function acknowledge(sent: CachedFile[], shas: Map<string, string>, choice?: Choice): Promise<void> {
    const updated = new Map<string, CachedFile>()
    for (const file of sent) {
      const current = files.get(file.path) ?? file
      updated.set(file.path, { ...current, baseSha: file.text === null ? null : shas.get(file.path)!, mode: file.mode })
    }
    const paths: string[] = []
    if (choice) {
      const { before, after, copy } = choice
      const current = files.get(before.path)
      const sentVersion = updated.get(after.path)
      const baseSha = sentVersion ? sentVersion.baseSha : after.baseSha
      if (current === before) {
        updated.set(after.path, { ...after, baseSha })
        if (didChange(before, after)) paths.push(after.path)
      } else if (current) {
        updated.set(after.path, { ...current, baseSha, mode: after.mode })
      }
      if (copy && !files.has(copy.path)) paths.push(copy.path)
    }
    if (updated.size) {
      await save({
        files: [...updated.values()].filter((file) => file.text !== null || file.baseSha !== null),
        dropFiles: [...updated.values()].filter((file) => file.text === null && file.baseSha === null).map((file) => file.path)
      })
    }
    update()
    changed(paths)
  }

  async function performSync(resolution?: ConflictResolution, original?: CachedFile): Promise<EngineState> {
    const current = vault
    if (!current) return state()
    editedDuringSync = new Set()
    update({ phase: 'syncing', message: undefined })
    try {
      const api = github()
      for (let retries = 0; retries <= 3; retries++) {
        const remote = await api.tree(current)
        const texts = await download(api, current, remote, true, original?.path)
        const { pending, conflicts, choice, paths } = await mutate(() => prepare(remote, texts, resolution, original))
        await forEachLimited(conflicts, async (conflict) => {
          Object.assign(conflict, await api.lastChange(current, remote.head, conflict.path))
        })
        update({ conflicts: conflicts.map((conflict) => ({
          ...conflict, localDeleted: files.get(conflict.path)?.text == null
        })) })
        changed(paths)
        for (const file of pending) {
          if (file.text !== null) ensureWritable(remote, file.path)
        }
        let shas = new Map<string, string>()
        if (pending.length) {
          const result = await api.push(current, remote, pending, commitMessage(device, now()))
          if (!result) continue
          shas = result
        } else if (choice && await api.head(current) !== remote.head) {
          continue
        }
        await mutate(() => acknowledge(pending, shas, choice))
        update({ phase: 'idle', lastSyncAt: now().toISOString() })
        return state()
      }
      throw new EngineError('other', 'O branch mudou várias vezes. Sincronize novamente.')
    } catch (cause) {
      const error = cause instanceof EngineError ? cause : new EngineError('other', 'Não foi possível sincronizar o vault.')
      const phase = error.kind === 'offline' || error.kind === 'auth' ? error.kind : 'error'
      update({ phase, message: error.message })
      return state()
    } finally {
      editedDuringSync = undefined
    }
  }

  function sync(): Promise<EngineState> {
    inFlight ??= network(() => performSync()).finally(() => {
      inFlight = undefined
      if (automaticQueued) {
        automaticQueued = false
        autoSync()
      }
    })
    return inFlight
  }

  return {
    async init() {
      await mutate(async () => {
        if (initialized) return
        try {
          const cached = await store.load()
          if (cached.device) device = cached.device
          else await save({ device })
          session = cached.session
          vault = cached.vault
          for (const file of cached.files) files.set(file.path, file)
        } catch {
          throw new EngineError('storage', 'Não foi possível abrir o cache local.')
        }
        initialized = true
        update()
        if (options.autoSync !== false) {
          auto = enableAutoSync(autoSync)
          autoSync()
        }
        const storage = globalThis.navigator?.storage
        if (storage?.persist) void Promise.resolve().then(() => storage.persist()).catch(() => {})
      })
      return { account: session ? { ...session.account } : null, vault: vault ? { ...vault } : null }
    },

    connect(token) {
      return network(async () => {
        const trimmed = token.trim()
        const account = await github(trimmed).account()
        await mutate(async () => {
          await save({ session: { token: trimmed, account }, device })
          session = { token: trimmed, account }
          if (status.phase === 'auth') update({ phase: 'idle', message: undefined })
        })
        return { ...account }
      })
    },

    disconnect() {
      const before = edits
      return network(() => mutate(async () => {
        if (edits !== before) throw new EngineError('other', 'Há novas alterações no vault. Confirme novamente.')
        await save({ clear: true })
        vault = undefined
        session = undefined
        device = { id: cryptoId(), name: defaultDevice }
        auto?.cancel()
        automaticQueued = false
        update({ phase: 'idle', conflicts: [], message: undefined, lastSyncAt: undefined })
      }))
    },

    async listRepos() {
      return github().listRepos()
    },

    openVault(nwo) {
      return network(async () => {
        const name = checkRepository(nwo)
        if (vault?.nwo.toLowerCase() === name.toLowerCase()) {
          await performSync()
          return { ...vault }
        }
        refuseSwitch()
        const api = github()
        const target = await api.vault(name)
        const remote = await api.tree(target.vault, target.empty)
        const texts = await download(api, target.vault, remote, false)
        const loaded = [...remote.files.values()].map((entry) => remoteVersion(emptyFile(entry.path), entry, texts))
        return mutate(async () => {
          refuseSwitch()
          await save({ vault: target.vault, replaceFiles: true, files: loaded })
          vault = target.vault
          auto?.cancel()
          update({ phase: 'idle', conflicts: [], message: undefined, lastSyncAt: now().toISOString() })
          return { ...vault }
        })
      })
    },

    device: () => ({ ...device }),

    setDeviceName(name) {
      return mutate(async () => {
        const next = { ...device, name: cleanDeviceName(name, defaultDevice) }
        await save({ device: next })
        device = next
      })
    },

    async listTree() {
      return makeTree([...files.values()].filter((file) => file.text !== null && isVaultPath(file.path)).map((file) => file.path))
    },

    async readFile(path) {
      checkPath(path)
      return read(path).text!
    },

    writeFile(path, text, seen) {
      return mutate(async () => {
        requireVault()
        checkPath(path)
        const file = files.get(path) ?? emptyFile(path)
        if (file.text !== null && sameContent(path, file.text, text)) return
        checkLocalDestination(path)
        const updated: CachedFile[] = [{ ...file, text, localSha: await blobSha(text) }]
        // O sync trouxe outra versão durante a edição: guarda essa versão antes de gravar por cima.
        let copy: string | undefined
        if (seen !== undefined && file.text !== null && !sameContent(path, file.text, seen)) {
          const taken = new Set(Array.from(files.keys(), (item) => item.toLowerCase()))
          copy = conflictCopyPath(path, 'outra versão', now(), (item) => taken.has(item.toLowerCase()))
          updated.push({ ...emptyFile(copy), text: file.text, localSha: file.localSha })
        }
        await localChange(...updated)
        return copy
      })
    },

    rename(from, to) {
      return mutate(async () => {
        requireVault()
        checkPath(from)
        checkPath(to)
        const file = read(from)
        const lower = to.toLowerCase()
        if ([...files.values()].some((entry) => entry.text !== null && entry.path.toLowerCase() === lower)) {
          throw new EngineError('other', 'Já existe um arquivo com esse nome.')
        }
        checkLocalDestination(to, from)
        const destination = files.get(to) ?? emptyFile(to)
        await localChange(
          { ...file, text: null, localSha: null },
          { ...destination, text: file.text, localSha: file.localSha, mode: file.mode }
        )
      })
    },

    remove(path) {
      return mutate(async () => {
        requireVault()
        checkPath(path)
        const file = files.get(path)
        if (file?.text != null) await localChange({ ...file, text: null, localSha: null })
      })
    },

    state,

    onState(listener) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },

    onFilesChanged(listener) {
      fileListeners.add(listener)
      return () => { fileListeners.delete(listener) }
    },

    sync,

    resolve(resolution) {
      const original = status.conflicts.some(({ path }) => path === resolution.path) ? files.get(resolution.path) : undefined
      return network(() => performSync(resolution, original))
    }
  }
}
