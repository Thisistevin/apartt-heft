// Motor falso, em memória, só para desenvolver a interface (?dev&fake). Dados inventados.
// `?dev&fake=new` começa desconectado; `?dev&fake=conflict` começa com um conflito.
// Pelo console: __fake.remote(caminho, texto), __fake.conflict(caminho), __fake.offline(true).
import { commitMessage, conflictCopyPath, sameContent, type ConflictInfo, type ConflictResolution, type Device } from '@shared/sync'
import { newDocument, serializeDocument, titleFromPath, type HeftDocument, type TreeNode } from '@shared/types'
import { EngineError, type EngineState, type MobileEngine, type MobileVault, type SyncPhase } from '../engine/types'

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

const base = (id: string, type: string, x: number, y: number, width: number, height: number, extra: object = {}): object => ({
  id,
  type,
  x,
  y,
  width,
  height,
  angle: 0,
  strokeColor: '#1e1e1e',
  backgroundColor: 'transparent',
  fillStyle: 'solid',
  strokeWidth: 2,
  strokeStyle: 'solid',
  roughness: 1,
  opacity: 100,
  groupIds: [],
  frameId: null,
  roundness: type === 'rectangle' ? { type: 3 } : null,
  seed: id.length * 7919 + Math.round(x + y),
  version: 1,
  versionNonce: 1,
  isDeleted: false,
  boundElements: null,
  link: null,
  locked: false,
  ...extra
})

const text = (id: string, value: string, x: number, y: number, width: number, containerId: string | null = null): object =>
  base(id, 'text', x, y, width, 25, {
    text: value,
    originalText: value,
    fontSize: 20,
    fontFamily: 5,
    textAlign: containerId ? 'center' : 'left',
    verticalAlign: containerId ? 'middle' : 'top',
    containerId,
    autoResize: true,
    lineHeight: 1.25
  })

function sketch(patch: Partial<HeftDocument>): string {
  return serializeDocument({ ...newDocument(), ...patch })
}

const board = (title: string): HeftDocument['boards'][string] => ({
  title,
  lists: [
    {
      id: 'l1',
      title: 'A fazer',
      color: 'blue',
      cards: [
        { id: 'c1', title: 'Escrever o gancho', description: 'Três versões, ligar com [[Ideias]]' },
        { id: 'c2', title: 'Separar referências', labels: ['#e03131', '#1971c2'] },
        { id: 'c3', title: 'Comprar fita para o cenário', color: 'yellow' }
      ]
    },
    { id: 'l2', title: 'Fazendo', color: 'yellow', cards: [{ id: 'c4', title: 'Roteiro do episódio 2' }] },
    { id: 'l3', title: 'Feito', color: 'green', cards: [{ id: 'c5', title: 'Escolher o tema', done: true }] }
  ]
})

function sample(): Map<string, string> {
  return new Map([
    [
      'Ideias.md',
      '# Ideias\n\nCoisas para testar **esta semana**, ligadas ao [[Roteiro]].\n\n- [ ] Gravar a abertura\n- [x] Escolher a música\n- Um trecho em <span data-color="blue">azul</span> e ==destacado==\n\n## Depois <!-- color:teal -->\n\nAnotar o que funcionou.\n'
    ],
    [
      'Roteiro.heft.json',
      sketch({
        mode: 'visual',
        markdown: '# Roteiro\n\nAbertura curta.\n',
        canvas: {
          elements: [
            base('box', 'rectangle', 0, 0, 220, 90, { boundElements: [{ type: 'text', id: 'boxText' }] }),
            text('boxText', 'Gancho inicial', 40, 32, 140, 'box'),
            base('circle', 'ellipse', 320, -10, 200, 110, {
              backgroundColor: '#b2f2bb',
              boundElements: [{ type: 'text', id: 'circleText' }]
            }),
            text('circleText', 'Demonstração', 360, 32, 120, 'circle'),
            base('arrow', 'arrow', 228, 45, 84, 0, { points: [[0, 0], [84, 0]], endArrowhead: 'arrow' }),
            text('free', 'Gravar na sexta de manhã', 0, 140, 280),
            base('boardEl', 'embeddable', 0, 210, 900, 420, { link: 'heft-board://b1', strokeColor: 'transparent' })
          ],
          appState: { viewBackgroundColor: '#ffffff' },
          files: {}
        },
        boards: { b1: board('Produção') }
      })
    ],
    ['Lançamento.heft.json', sketch({ boards: { b2: board('Lançamento') } })],
    ['Estudos/Resumo.md', '# Resumo\n\nNotas de aula.\n'],
    ['Estudos/Mapa mental.heft.json', sketch({ canvas: { elements: [text('m1', 'Centro', 0, 0, 70)], appState: {}, files: {} } })]
  ])
}

export function createFakeEngine(option: string): MobileEngine {
  const files = sample()
  const dirty = new Set<string>()
  const conflicts = new Map<string, { info: ConflictInfo; remote: string | null }>()
  const stateListeners = new Set<(s: EngineState) => void>()
  const fileListeners = new Set<(paths: string[]) => void>()
  const writes: string[] = []
  let device: Device = { id: 'fake-device', name: 'iPhone' }
  let account = option === 'new' ? null : { login: 'fulano' }
  let vault: MobileVault | null = option === 'new' ? null : { nwo: 'fulano/meu-vault', name: 'meu-vault', branch: 'main' }
  let phase: SyncPhase = 'idle'
  let offline = false
  let timer: ReturnType<typeof setTimeout> | undefined
  let current: Promise<EngineState> | null = null

  const state = (): EngineState => ({
    phase,
    pending: dirty.size,
    conflicts: [...conflicts.values()].map((c) => c.info),
    message: phase === 'auth' ? 'O token expirou. Gere outro no GitHub.' : undefined,
    lastSyncAt: new Date().toISOString()
  })
  const emit = (): void => stateListeners.forEach((cb) => cb(state()))
  const changed = (paths: string[]): void => fileListeners.forEach((cb) => cb(paths))

  const addConflict = (path: string, remote: string | null): void => {
    conflicts.set(path, {
      info: {
        path,
        remoteSha: remote === null ? null : `sha-${remote.length}-${Date.now()}`,
        localDeleted: !files.has(path),
        remoteDevice: 'MacBook',
        remoteAt: new Date(Date.now() - 3_600_000).toISOString()
      },
      remote
    })
    dirty.add(path)
    emit()
  }

  const run = async (): Promise<EngineState> => {
    phase = 'syncing'
    emit()
    await wait(500)
    if (offline) phase = 'offline'
    else {
      phase = 'idle'
      for (const path of dirty) if (!conflicts.has(path)) dirty.delete(path)
    }
    emit()
    return state()
  }
  const sync = (): Promise<EngineState> => (current ??= run().finally(() => (current = null)))
  const schedule = (): void => {
    clearTimeout(timer)
    timer = setTimeout(() => void sync(), 1500)
  }

  if (option === 'conflict') {
    const mine = files.get('Ideias.md')!
    addConflict('Ideias.md', mine + '\nLinha escrita no Mac.\n')
  }

  const engine: MobileEngine = {
    init: async () => ({ account, vault }),
    async connect(token) {
      await wait(300)
      if (token === 'errado') throw new EngineError('auth', 'O GitHub recusou este token.')
      account = { login: 'fulano' }
      phase = 'idle'
      return account
    },
    async disconnect() {
      account = null
      vault = null
      dirty.clear()
      conflicts.clear()
    },
    listRepos: async () => [
      { nameWithOwner: 'fulano/meu-vault', description: 'Notas e sketches', isPrivate: true, url: '' },
      { nameWithOwner: 'fulano/vault-de-trabalho', isPrivate: true, url: '' }
    ],
    async openVault(nwo) {
      await wait(400)
      vault = { nwo, name: nwo.split('/')[1], branch: 'main' }
      return vault
    },
    device: () => device,
    async setDeviceName(name) {
      device = { ...device, name: name.trim() }
    },
    async listTree() {
      const root: TreeNode[] = []
      for (const path of [...files.keys()].sort()) {
        const parts = path.split('/')
        let level = root
        parts.forEach((name, i) => {
          const here = parts.slice(0, i + 1).join('/')
          let node = level.find((n) => n.path === here)
          if (!node) {
            node = i === parts.length - 1 ? { name, path: here, kind: 'file' } : { name, path: here, kind: 'dir', children: [] }
            level.push(node)
          }
          level = node.children ?? []
        })
      }
      return root
    },
    async readFile(path) {
      const value = files.get(path)
      if (value === undefined) throw new EngineError('not-found', `Arquivo não encontrado: ${titleFromPath(path)}`)
      return value
    },
    async writeFile(path, value, seen) {
      const before = files.get(path)
      if (before !== undefined && sameContent(path, before, value)) return
      let copy: string | undefined
      if (seen !== undefined && before !== undefined && !sameContent(path, before, seen)) {
        copy = conflictCopyPath(path, 'outra versão', new Date(), (p) => files.has(p))
        files.set(copy, before)
        dirty.add(copy)
      }
      files.set(path, value)
      writes.push(path)
      dirty.add(path)
      emit()
      schedule()
      return copy
    },
    async rename(from, to) {
      if ([...files.keys()].some((p) => p !== from && p.toLowerCase() === to.toLowerCase())) {
        throw new EngineError('other', 'Já existe um arquivo com esse nome.')
      }
      files.set(to, files.get(from)!)
      files.delete(from)
      dirty.add(to)
      emit()
      schedule()
    },
    async remove(path) {
      files.delete(path)
      dirty.add(path)
      emit()
      schedule()
    },
    state,
    onState(cb) {
      stateListeners.add(cb)
      return () => void stateListeners.delete(cb)
    },
    onFilesChanged(cb) {
      fileListeners.add(cb)
      return () => void fileListeners.delete(cb)
    },
    sync,
    async resolve({ path, choice, remoteSha }: ConflictResolution) {
      const conflict = conflicts.get(path)
      if (!conflict || conflict.info.remoteSha !== remoteSha) return state()
      conflicts.delete(path)
      const touched = [path]
      if (choice === 'both' && files.has(path)) {
        const copy = conflictCopyPath(path, device.name, new Date(), (p) => files.has(p))
        files.set(copy, files.get(path)!)
        touched.push(copy)
      }
      if (choice !== 'mine') {
        if (conflict.remote === null) files.delete(path)
        else files.set(path, conflict.remote)
        dirty.delete(path)
      }
      changed(touched)
      return sync()
    }
  }

  Object.assign(window, {
    __fake: {
      files,
      writes,
      commit: () => commitMessage(device),
      remote(path: string, value: string | null) {
        if (value === null) files.delete(path)
        else files.set(path, value)
        changed([path])
        emit()
      },
      conflict: (path: string) => addConflict(path, (files.get(path) ?? '') + '\nMudança no Mac.\n'),
      offline(value: boolean) {
        offline = value
        void sync()
      },
      auth() {
        phase = 'auth'
        emit()
      }
    }
  })
  return engine
}
