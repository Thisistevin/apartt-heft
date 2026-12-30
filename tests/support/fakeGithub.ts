import { createHash } from 'node:crypto'

type InputFile = string | { text: string; mode?: string; type?: string }
type Edit = { path: string; text: string | null; nwo?: string; device?: string; at?: string }
interface Entry {
  mode: string
  type: string
  sha: string
}
interface Commit {
  sha: string
  tree: string
  parent: string | null
  message: string
  date: string
  changed: Set<string>
}
interface Repository {
  name: string
  branch: string
  head: string | null
  trees: Map<string, Map<string, Entry>>
  commits: Map<string, Commit>
}
interface TreeChange {
  path: string
  mode: string
  type: string
  sha?: string | null
  content?: string
}

const origin = 'http://localhost:8787'
const defaultDate = '2026-12-30T15:00:00.000Z'
const hash = (text: string) => createHash('sha1').update(text).digest('hex')
const respond = (body: unknown, status = 200, headers?: HeadersInit) => Response.json(body, { status, headers })

export function createFakeGithub(initial?: Record<string, InputFile>) {
  const repos = new Map<string, Repository>()
  const defaultRepo = 'heft/vault'
  const blobs = new Map<string, string>()
  const requests: Array<{ method: string; path: string; cache: RequestCache }> = []
  const commits: Commit[] = []
  const patches: Array<{ sha: string; force: boolean }> = []
  const treeChanges: Array<{ base_tree: string; tree: TreeChange[] }> = []
  const racing: Edit[] = []
  const failures: Array<{ method: string; route: RegExp; status: number; headers?: HeadersInit }> = []
  let active = 0

  function addBlob(text: string): string {
    const sha = hash(`blob ${Buffer.byteLength(text)}\0${text}`)
    blobs.set(sha, text)
    return sha
  }

  function addTree(repo: Repository, entries: Map<string, Entry>): string {
    const sha = hash(JSON.stringify([...entries].sort(([a], [b]) => a.localeCompare(b))))
    repo.trees.set(sha, entries)
    return sha
  }

  function addCommit(repo: Repository, tree: string, parent: string | null, message: string, date: string): Commit {
    const before = parent ? repo.trees.get(repo.commits.get(parent)!.tree)! : new Map<string, Entry>()
    const after = repo.trees.get(tree)!
    const changed = new Set([...before.keys(), ...after.keys()].filter((path) =>
      JSON.stringify(before.get(path)) !== JSON.stringify(after.get(path))))
    const sha = hash(JSON.stringify({ tree, parent, message, date }))
    const commit = { sha, tree, parent, message, date, changed }
    repo.commits.set(sha, commit)
    return commit
  }

  function addRepo(nwo: string, files: Record<string, InputFile> | null, branch = 'main'): void {
    const repo: Repository = {
      name: nwo.split('/')[1], branch, head: null, trees: new Map(), commits: new Map()
    }
    repos.set(nwo.toLowerCase(), repo)
    if (!files) return
    const entries = new Map<string, Entry>()
    for (const [path, value] of Object.entries(files)) {
      const file = typeof value === 'string' ? { text: value } : value
      entries.set(path, { mode: file.mode ?? '100644', type: file.type ?? 'blob', sha: addBlob(file.text) })
    }
    const tree = addTree(repo, entries)
    repo.head = addCommit(repo, tree, null, 'Vault inicial', defaultDate).sha
  }

  function currentFiles(repo: Repository): Map<string, Entry> {
    return repo.head ? repo.trees.get(repo.commits.get(repo.head)!.tree)! : new Map()
  }

  function edit({ path, text, nwo = defaultRepo, device = 'Mac', at = defaultDate }: Edit): void {
    const repo = repos.get(nwo.toLowerCase())
    if (!repo) throw new Error('Repositório de teste ausente.')
    const entries = new Map(currentFiles(repo))
    if (text === null) entries.delete(path)
    else entries.set(path, { mode: entries.get(path)?.mode ?? '100644', type: 'blob', sha: addBlob(text) })
    const tree = addTree(repo, entries)
    repo.head = addCommit(repo, tree, repo.head, `Edição remota\n\nHeft-Device: ${device}\n`, at).sha
  }

  function treeEntries(entries: Map<string, Entry>, recursive = true) {
    const all = new Map(entries)
    for (const path of entries.keys()) {
      let end = path.lastIndexOf('/')
      while (end > 0) {
        const dir = path.slice(0, end)
        if (!all.has(dir)) all.set(dir, { mode: '040000', type: 'tree', sha: hash(dir) })
        end = path.lastIndexOf('/', end - 1)
      }
    }
    return [...all].filter(([path]) => recursive || !path.includes('/')).map(([path, entry]) => ({ path, ...entry }))
  }

  addRepo(defaultRepo, initial ?? { 'Notas.md': '# Heft' })

  const fake = {
    requests, commits, patches, treeChanges, addRepo, edit,
    offline: false,
    truncated: false,
    treeResponseRecursive: true,
    repoPageSize: 100,
    peakBlobs: 0,
    intercept: undefined as ((request: Request) => void | Response | Promise<void | Response>) | undefined,
    failNext(method: string, route: RegExp, status: number, headers?: HeadersInit) {
      failures.push({ method, route, status, headers })
    },
    raceNextPatch(change: Edit) {
      racing.push(change)
    },
    sha(path: string, nwo = defaultRepo): string | null {
      return currentFiles(repos.get(nwo.toLowerCase())!).get(path)?.sha ?? null
    },
    text(path: string, nwo = defaultRepo): string | null {
      const sha = fake.sha(path, nwo)
      return sha ? blobs.get(sha) ?? null : null
    },
    async fetch(input: string | URL | Request, init?: RequestInit): Promise<Response> {
      const request = new Request(input, init)
      const url = new URL(request.url)
      const { method } = request
      const path = url.pathname + url.search
      requests.push({ method, path, cache: request.cache })
      if (fake.offline) throw new TypeError('Rede indisponível no teste.')
      if (!/^Bearer fake/.test(request.headers.get('authorization') ?? '')) return respond({}, 401)
      const inBlob = /\/git\/blobs\//.test(url.pathname)
      if (inBlob) fake.peakBlobs = Math.max(fake.peakBlobs, ++active)
      try {
        const intercepted = await fake.intercept?.(request)
        if (intercepted) return intercepted
        const failure = failures.findIndex((item) => method === item.method && item.route.test(path))
        if (failure !== -1) {
          const [item] = failures.splice(failure, 1)
          return respond({}, item.status, item.headers)
        }
        if (method === 'GET' && url.pathname === '/user') return respond({ login: 'heft-teste' })
        if (method === 'GET' && url.pathname === '/user/repos') {
          const page = Number(url.searchParams.get('page') ?? 1)
          const size = Math.min(Number(url.searchParams.get('per_page') ?? 30), fake.repoPageSize)
          const entries = [...repos.keys()].slice((page - 1) * size, page * size)
          const headers: HeadersInit = repos.size > page * size
            ? { Link: `<${url.origin}/user/repos?per_page=100&page=${page + 1}>; rel="next"` }
            : {}
          return respond(entries.map((name) => ({
            full_name: name, description: null, private: true, html_url: `https://github.com/${name}`
          })), 200, headers)
        }
        if (method === 'POST' && url.pathname === '/__edit') {
          const change = await request.json() as Edit
          if (!change.path || !(typeof change.text === 'string' || change.text === null)) return respond({}, 400)
          edit(change)
          return respond({ sha: fake.sha(change.path, change.nwo) })
        }
        const [root, owner, name, ...route] = url.pathname.slice(1).split('/').map(decodeURIComponent)
        const repo = repos.get(`${owner}/${name}`.toLowerCase())
        if (root !== 'repos' || !repo) return respond({}, 404)
        if (method === 'GET' && route.length === 0) return respond({ name: repo.name, default_branch: repo.branch, size: repo.head ? 1 : 0 })
        if (method === 'GET' && route[0] === 'commits') {
          const file = url.searchParams.get('path') ?? ''
          let commit = repo.commits.get(url.searchParams.get('sha') ?? repo.head ?? '')
          while (commit && !commit.changed.has(file)) commit = repo.commits.get(commit.parent ?? '')
          return respond(commit ? [{ commit: { message: commit.message, committer: { date: commit.date } } }] : [])
        }
        const [, resource, id] = route
        if (route[0] !== 'git') return respond({}, 404)
        if (resource === 'ref' && method === 'GET' && route.slice(2).join('/') === `heads/${repo.branch}`) {
          if (!repo.head) return respond({}, 409)
          return respond({ object: { sha: repo.head } })
        }
        if (resource === 'commits' && method === 'GET') {
          const commit = repo.commits.get(id)
          return commit ? respond({ sha: commit.sha, tree: { sha: commit.tree }, message: commit.message }) : respond({}, 404)
        }
        if (resource === 'trees' && method === 'GET') {
          const entries = repo.trees.get(id)
          return entries
            ? respond({ sha: id, tree: treeEntries(entries, url.searchParams.has('recursive')), truncated: fake.truncated })
            : respond({}, 404)
        }
        if (resource === 'blobs' && method === 'GET') {
          const text = blobs.get(id)
          return text === undefined ? respond({}, 404) : respond({
            sha: id, encoding: 'base64', content: Buffer.from(text).toString('base64').replace(/.{60}/g, '$&\n')
          })
        }
        if (resource === 'trees' && method === 'POST') {
          const input = await request.json() as { base_tree: string; tree: TreeChange[] }
          treeChanges.push(input)
          const base = repo.trees.get(input.base_tree)
          if (!base) return respond({}, 422)
          const entries = new Map(base)
          for (const change of input.tree) {
            if (change.sha === null) entries.delete(change.path)
            else if (change.content !== undefined) entries.set(change.path, {
              mode: change.mode, type: change.type, sha: addBlob(change.content)
            })
            else return respond({}, 422)
          }
          return respond({ sha: addTree(repo, entries), tree: treeEntries(entries, fake.treeResponseRecursive) }, 201)
        }
        if (resource === 'commits' && method === 'POST') {
          const input = await request.json() as { tree: string; parents: string[]; message: string }
          if (!repo.trees.has(input.tree) || input.parents.length !== 1 || !repo.commits.has(input.parents[0])) return respond({}, 422)
          const commit = addCommit(repo, input.tree, input.parents[0], input.message, defaultDate)
          commits.push(commit)
          return respond({ sha: commit.sha }, 201)
        }
        if (resource === 'refs' && method === 'PATCH' && route.slice(2).join('/') === `heads/${repo.branch}`) {
          const input = await request.json() as { sha: string; force: boolean }
          patches.push(input)
          const concurrent = racing.shift()
          if (concurrent) edit(concurrent)
          const commit = repo.commits.get(input.sha)
          if (!commit || commit.parent !== repo.head || input.force !== false) return respond({}, 422)
          repo.head = input.sha
          return respond({ object: { sha: repo.head } })
        }
        return respond({}, 404)
      } finally {
        if (inBlob) active--
      }
    }
  }
  return fake
}

export function createExampleGithub() {
  const base = {
    angle: 0, strokeColor: '#1e1e1e', backgroundColor: 'transparent', fillStyle: 'solid',
    strokeWidth: 2, strokeStyle: 'solid', roughness: 0, opacity: 100, groupIds: [],
    frameId: null, roundness: null, seed: 123, version: 1, versionNonce: 1, isDeleted: false,
    boundElements: null, updated: 0, link: null, locked: false
  }
  const text = {
    ...base, type: 'text', fontSize: 20, fontFamily: 1, textAlign: 'left', verticalAlign: 'top',
    containerId: null, lineHeight: 1.25, height: 25, autoResize: true
  }
  const document = {
    type: 'apartt-heft', version: 2, id: 'exemplo', mode: 'visual', markdown: '',
    createdAt: defaultDate, updatedAt: defaultDate,
    canvas: {
      appState: {}, files: {},
      elements: [
        { ...text, id: 'titulo', x: 20, y: 20, width: 240, text: 'Planejamento ✨', originalText: 'Planejamento ✨' },
        { ...text, id: 'nota', x: 20, y: 64, width: 240, text: 'Notas da semana', originalText: 'Notas da semana' },
        { ...base, id: 'retangulo', type: 'rectangle', x: 20, y: 112, width: 230, height: 84, boundElements: [{ id: 'dentro', type: 'text' }] },
        { ...text, id: 'dentro', x: 58, y: 141, width: 154, text: 'Uma ideia', originalText: 'Uma ideia',
          containerId: 'retangulo', textAlign: 'center', verticalAlign: 'middle' },
        { ...base, id: 'board-elemento', type: 'embeddable', x: 280, y: 20, width: 720, height: 360, link: 'heft-board://projeto' }
      ]
    },
    boards: {
      projeto: {
        title: 'Projeto',
        lists: [
          { id: 'fazer', title: 'A fazer', cards: [{ id: 'passo-1', title: 'Escrever o rascunho' }] },
          { id: 'andamento', title: 'Fazendo', cards: [{ id: 'passo-2', title: 'Organizar as ideias' }] },
          { id: 'feito', title: 'Feito', cards: [{ id: 'passo-3', title: 'Criar o vault' }] }
        ]
      }
    }
  }
  return createFakeGithub({
    'Boas-vindas.md': '# Vault de exemplo\n\nEdite este arquivo ou abra [[Projetos/Planejamento]].\n',
    'Projetos/Planejamento.heft.json': JSON.stringify(document, null, 2) + '\n'
  })
}

export const fakeOrigin = origin
