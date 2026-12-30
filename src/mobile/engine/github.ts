import { deviceFromMessage, type ConflictInfo } from '@shared/sync'
import type { RemoteRepo } from '@shared/types'
import { blobSha, isVaultPath } from './files'
import type { CachedFile, FileMode } from './store'
import { EngineError, type Account, type MobileVault } from './types'

interface TreeEntry {
  path: string
  mode: string
  type: string
  sha: string
}

export interface RemoteFile extends TreeEntry {
  mode: FileMode
}

export interface RemoteTree {
  head: string
  sha: string
  entries: Map<string, TreeEntry>
  files: Map<string, RemoteFile>
}

const github = 'https://api.github.com'

function encodePath(path: string): string {
  return path.split('/').map(encodeURIComponent).join('/')
}

function httpError(response: Response, writing: boolean): EngineError {
  if (response.status === 401) return new EngineError('auth', 'Token inválido ou expirado.')
  if (response.status === 429 || (response.status === 403 && response.headers.get('x-ratelimit-remaining') === '0')) {
    return new EngineError('rate-limit', 'Limite do GitHub atingido. Tente mais tarde.')
  }
  if (writing && [403, 404].includes(response.status)) {
    return new EngineError('permission', 'O token precisa de Contents: Read and write neste repositório.')
  }
  if (response.status === 404) return new EngineError('not-found', 'Repositório ou referência não encontrada.')
  if (response.status === 403) return new EngineError('permission', 'Acesso negado pelo GitHub.')
  return new EngineError('other', 'O GitHub recusou a operação.')
}

export function createGithub(request: typeof fetch, apiBase: string, token: string) {
  let base: URL
  try {
    base = new URL(apiBase)
    if (!['http:', 'https:'].includes(base.protocol) || base.username || base.password || base.search || base.hash) {
      throw new Error()
    }
  } catch {
    throw new EngineError('other', 'Endereço da API inválido.')
  }
  if (base.origin !== github && !token.startsWith('fake')) {
    throw new EngineError('auth', 'Use um token de teste nesta API.')
  }
  const prefix = base.href.replace(/\/+$/, '')

  async function send(path: string, method = 'GET', body?: unknown): Promise<Response> {
    try {
      return await request(prefix + path, {
        method,
        cache: 'no-store',
        redirect: 'error',
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${token}`,
          'X-GitHub-Api-Version': '2022-11-28',
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' })
        },
        body: body === undefined ? undefined : JSON.stringify(body)
      })
    } catch {
      throw new EngineError('offline', 'Sem conexão com o GitHub.')
    }
  }

  async function json<T>(response: Response): Promise<T> {
    if (!response.ok) throw httpError(response, false)
    try {
      return await response.json() as T
    } catch {
      throw new EngineError('other', 'Resposta inválida do GitHub.')
    }
  }

  async function get<T>(path: string): Promise<T> {
    return json<T>(await send(path))
  }

  async function post<T>(path: string, body: unknown): Promise<T> {
    const response = await send(path, 'POST', body)
    if (!response.ok) throw httpError(response, true)
    return json<T>(response)
  }

  function repo(nwo: string): string {
    return `/repos/${encodePath(nwo)}`
  }

  function ref(vault: MobileVault, plural = false): string {
    return `${repo(vault.nwo)}/git/${plural ? 'refs' : 'ref'}/heads/${encodePath(vault.branch)}`
  }

  async function head(vault: MobileVault, empty = false): Promise<string> {
    const response = await send(ref(vault))
    if (response.status === 409 || (empty && response.status === 404)) {
      throw new EngineError('empty-repo', 'O repositório está vazio. Crie o primeiro commit no GitHub.')
    }
    return (await json<{ object: { sha: string } }>(response)).object.sha
  }

  return {
    async account(): Promise<Account> {
      const { login } = await get<Account>('/user')
      if (typeof login !== 'string' || !login) throw new EngineError('other', 'Conta inválida no GitHub.')
      return { login }
    },

    async listRepos(): Promise<RemoteRepo[]> {
      const repos: RemoteRepo[] = []
      for (let page = 1; ; page++) {
        const response = await send(`/user/repos?per_page=100&page=${page}`)
        const entries = await json<Array<{ full_name: string; description: string | null; private: boolean; html_url: string }>>(response)
        repos.push(...entries.map((entry) => ({
          nameWithOwner: entry.full_name,
          description: entry.description ?? undefined,
          isPrivate: entry.private,
          url: entry.html_url
        })))
        if (!/;\s*rel="next"/i.test(response.headers.get('link') ?? '')) return repos
      }
    },

    async vault(nwo: string): Promise<{ vault: MobileVault; empty: boolean }> {
      const response = await get<{ name: string; default_branch: string | null; size: number }>(repo(nwo))
      if (!response.default_branch) throw new EngineError('empty-repo', 'O repositório está vazio. Crie o primeiro commit no GitHub.')
      return { vault: { nwo, name: response.name, branch: response.default_branch }, empty: response.size === 0 }
    },

    head,

    async tree(vault: MobileVault, empty = false): Promise<RemoteTree> {
      const tip = await head(vault, empty)
      const path = `${repo(vault.nwo)}/git`
      const commit = await get<{ tree: { sha: string } }>(`${path}/commits/${encodeURIComponent(tip)}`)
      const sha = commit.tree.sha
      const result = await get<{ truncated: boolean; tree: TreeEntry[] }>(`${path}/trees/${encodeURIComponent(sha)}?recursive=1`)
      if (result.truncated) throw new EngineError('other', 'O GitHub retornou uma árvore incompleta. Tente com um vault menor.')
      const entries = new Map(result.tree.map((entry) => [entry.path, entry]))
      const files = new Map<string, RemoteFile>()
      for (const entry of result.tree) {
        const { mode } = entry
        if (entry.type === 'blob' && (mode === '100644' || mode === '100755') && isVaultPath(entry.path)) {
          files.set(entry.path, { ...entry, mode })
        }
      }
      return { head: tip, sha, entries, files }
    },

    async blob(vault: MobileVault, sha: string): Promise<string> {
      const blob = await get<{ encoding: string; content: string }>(`${repo(vault.nwo)}/git/blobs/${encodeURIComponent(sha)}`)
      let text: string
      try {
        if (blob.encoding !== 'base64') throw new Error()
        const bytes = Uint8Array.from(atob(blob.content), (char) => char.charCodeAt(0))
        text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes)
      } catch {
        throw new EngineError('other', 'O vault contém um arquivo sem texto UTF-8 válido.')
      }
      if (await blobSha(text) !== sha) throw new EngineError('other', 'O conteúdo recebido do GitHub não confere.')
      return text
    },

    async lastChange(vault: MobileVault, tip: string, path: string): Promise<Pick<ConflictInfo, 'remoteDevice' | 'remoteAt'>> {
      try {
        const query = new URLSearchParams({ sha: tip, path, per_page: '1' })
        const [entry] = await get<Array<{ commit: { message: string; committer: { date: string } | null } }>>(
          `${repo(vault.nwo)}/commits?${query}`
        )
        if (!entry) return {}
        return { remoteDevice: deviceFromMessage(entry.commit.message), remoteAt: entry.commit.committer?.date }
      } catch {
        return {}
      }
    },

    async push(vault: MobileVault, remote: RemoteTree, files: CachedFile[], message: string): Promise<Map<string, string> | null> {
      const path = `${repo(vault.nwo)}/git`
      const tree = await post<{ sha: string; tree: TreeEntry[] }>(`${path}/trees`, {
        base_tree: remote.sha,
        tree: files.map((file) => ({
          path: file.path,
          mode: file.mode,
          type: 'blob',
          ...(file.text === null ? { sha: null } : { content: file.text })
        }))
      })
      const shas = new Map(tree.tree.map((entry) => [entry.path, entry.sha]))
      if (files.some((file) => file.text !== null && !shas.has(file.path))) {
        const nested = await get<{ tree: TreeEntry[] }>(`${path}/trees/${encodeURIComponent(tree.sha)}?recursive=1`)
        for (const entry of nested.tree) shas.set(entry.path, entry.sha)
      }
      for (const file of files) {
        if (file.text !== null && shas.get(file.path) !== file.localSha) {
          throw new EngineError('other', 'O conteúdo gravado no GitHub não confere.')
        }
      }
      const commit = await post<{ sha: string }>(`${path}/commits`, {
        message,
        tree: tree.sha,
        parents: [remote.head]
      })
      const response = await send(ref(vault, true), 'PATCH', { sha: commit.sha, force: false })
      if (response.ok) return shas
      if ([409, 422].includes(response.status) && await head(vault) !== remote.head) return null
      throw httpError(response, true)
    }
  }
}
