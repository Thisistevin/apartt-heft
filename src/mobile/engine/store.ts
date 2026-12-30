import type { Device } from '@shared/sync'
import type { Account, MobileVault } from './types'

export type FileMode = '100644' | '100755'

export interface CachedFile {
  path: string
  baseSha: string | null
  text: string | null
  localSha: string | null
  mode: FileMode
}

export interface Session {
  account: Account
  token: string
}

interface Metadata {
  session: Session
  vault: MobileVault
  device: Device
}

export interface CachedVault extends Partial<Metadata> {
  files: CachedFile[]
}

export interface StoreChange extends Partial<Metadata> {
  files?: CachedFile[]
  dropFiles?: string[]
  replaceFiles?: boolean
  clear?: boolean
}

/** Cada gravação é atômica, inclusive quando altera vários caminhos. */
export interface Store {
  load(): Promise<CachedVault>
  save(change: StoreChange): Promise<void>
}

const metadataKeys = ['session', 'vault', 'device'] as const

export function createMemoryStore(): Store {
  let metadata: Partial<Metadata> = {}
  const files = new Map<string, CachedFile>()
  return {
    async load() {
      return structuredClone({ ...metadata, files: [...files.values()] })
    },
    async save(input) {
      const change = structuredClone(input)
      if (change.clear) metadata = {}
      if (change.clear || change.replaceFiles) files.clear()
      const { session, vault, device } = change
      metadata = { session: session ?? metadata.session, vault: vault ?? metadata.vault, device: device ?? metadata.device }
      for (const path of change.dropFiles ?? []) files.delete(path)
      for (const file of change.files ?? []) files.set(file.path, file)
    }
  }
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(transaction.error)
  })
}

export function createIndexedDBStore(): Store {
  let opening: Promise<IDBDatabase> | undefined
  function database(): Promise<IDBDatabase> {
    opening ??= Promise.resolve().then(() => {
      const request = indexedDB.open('heft-mobile', 1)
      request.onupgradeneeded = () => {
        request.result.createObjectStore('metadata')
        request.result.createObjectStore('files', { keyPath: 'path' })
      }
      return requestResult(request)
    }).catch((error: unknown) => {
      opening = undefined
      throw error
    })
    return opening
  }

  return {
    async load() {
      const transaction = (await database()).transaction(['metadata', 'files'])
      const metadata = transaction.objectStore('metadata')
      const [session, vault, device, files] = await Promise.all([
        requestResult<Session | undefined>(metadata.get('session')),
        requestResult<MobileVault | undefined>(metadata.get('vault')),
        requestResult<Device | undefined>(metadata.get('device')),
        requestResult<CachedFile[]>(transaction.objectStore('files').getAll()),
        transactionDone(transaction)
      ])
      return { session, vault, device, files }
    },
    async save(change) {
      const transaction = (await database()).transaction(['metadata', 'files'], 'readwrite')
      const done = transactionDone(transaction)
      const metadata = transaction.objectStore('metadata')
      const files = transaction.objectStore('files')
      try {
        if (change.clear) metadata.clear()
        if (change.clear || change.replaceFiles) files.clear()
        for (const key of metadataKeys) {
          if (change[key] !== undefined) metadata.put(change[key], key)
        }
        for (const path of change.dropFiles ?? []) files.delete(path)
        for (const file of change.files ?? []) files.put(file)
      } catch (error) {
        transaction.abort()
        await done.catch(() => {})
        throw error
      }
      await done
    }
  }
}
