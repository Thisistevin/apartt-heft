// Contrato compartilhado entre main, preload e renderer.
// Mudanças aqui afetam o formato dos arquivos no disco: mantenha retrocompatível.
import type { ColorKey, FontKey } from './palette'
import type { ConflictInfo, ConflictResolution, Device } from './sync'
export type { ColorKey, FontKey } from './palette'

export const HEFT_EXT = '.heft.json'
export const HEFT_TYPE = 'apartt-heft'
export const HEFT_VERSION = 2

export type EditorMode = 'visual' | 'markdown'
/** @deprecated v1: o board agora é um elemento dentro do canvas. Mantido só para ler arquivos antigos. */
export type VisualView = 'canvas' | 'board'

export interface BoardCard {
  id: string
  title: string
  description?: string
  /** cores livres em hex, ex.: "#e03131" */
  labels?: string[]
  done?: boolean
  /** cor do cartão (preenchimento semitransparente da paleta) */
  color?: ColorKey
  /** fonte do cartão; ausente = fonte do board */
  font?: FontKey
}

export interface BoardList {
  id: string
  title: string
  cards: BoardCard[]
  /** cor da lista (preenchimento semitransparente da paleta) */
  color?: ColorKey
}

export interface BoardData {
  title?: string
  lists: BoardList[]
  /** fonte do board; ausente = fonte do documento */
  font?: FontKey
}

/** Prefixo do `link` do elemento `embeddable` do Excalidraw que hospeda um board: `heft-board://<boardId>` */
export const BOARD_LINK_PREFIX = 'heft-board://'

/** Cena do Excalidraw, serializada como JSON simples. */
export interface CanvasData {
  elements: unknown[]
  appState?: Record<string, unknown>
  files?: Record<string, unknown>
}

/** Conteúdo de um arquivo `*.heft.json` no vault. */
export interface HeftDocument {
  type: typeof HEFT_TYPE
  version: number
  id: string
  mode: EditorMode
  /** fonte padrão deste arquivo; ausente = padrão do app */
  font?: FontKey
  markdown: string
  canvas: CanvasData
  /**
   * Boards embutidos no canvas, por id. Cada um é desenhado por um elemento `embeddable`
   * do Excalidraw cujo `link` é `heft-board://<id>`.
   */
  boards: Record<string, BoardData>
  /** @deprecated v1 */
  visualView?: VisualView
  /** @deprecated v1: board único. `parseDocument` migra para `boards`. */
  board?: BoardData
  createdAt: string
  updatedAt: string
}

export interface TreeNode {
  name: string
  /** caminho relativo à raiz do vault, com "/" */
  path: string
  kind: 'file' | 'dir'
  children?: TreeNode[]
}

export interface VaultInfo {
  root: string
  name: string
}

export interface GhStatus {
  ghInstalled: boolean
  ghPath?: string
  brewInstalled: boolean
  loggedIn: boolean
  user?: string
}

export interface GitStatus {
  isRepo: boolean
  hasRemote: boolean
  remoteUrl?: string
  branch?: string
  /** arquivos modificados não commitados */
  dirty: number
  ahead: number
  behind: number
}

export interface RemoteRepo {
  nameWithOwner: string
  description?: string
  isPrivate: boolean
  url: string
}

export interface SyncResult {
  ok: boolean
  message: string
  /** arquivos que precisam da escolha do usuário; nada foi enviado enquanto houver algum */
  conflicts?: ConflictInfo[]
}

export interface SyncOptions {
  /** vault que o pedido tem em vista; se outro já estiver aberto, nada é feito */
  root: string
  device: Device
  resolutions?: ConflictResolution[]
}

/** Resultado da checagem do GitHub. Ela nunca cria commit nem envia nada. */
export interface RemoteCheck {
  /** false = sem remote, offline ou sem acesso; `message` explica quando houver o que explicar */
  ok: boolean
  message?: string
  /** o vault local foi atualizado (fast-forward, só quando não há alteração local) */
  updated: boolean
  /** arquivos alterados aqui e no GitHub */
  conflicts: ConflictInfo[]
}

/** Linhas de saída de comandos longos (instalar gh, login, clone, sync). */
export interface ProcessLog {
  stream: 'stdout' | 'stderr' | 'info'
  text: string
}

export interface VaultChangeEvent {
  kind: 'add' | 'change' | 'unlink' | 'addDir' | 'unlinkDir' | 'rescan'
  path: string
}

/** API exposta em `window.heft` pelo preload. Todos os caminhos são relativos ao vault. */
export interface HeftApi {
  platform: NodeJS.Platform
  // vault
  openVaultDialog(): Promise<VaultInfo | null>
  createVaultDialog(): Promise<VaultInfo | null>
  openVault(root: string): Promise<VaultInfo | null>
  getVault(): Promise<VaultInfo | null>
  listTree(): Promise<TreeNode[]>
  readFile(rel: string): Promise<string>
  /**
   * `seen` é o texto do disco que o editor conhece. Se o arquivo mudou por fora desde então, a versão
   * do disco é guardada numa cópia antes da gravação, e o caminho dela é devolvido.
   */
  writeFile(rel: string, content: string, seen?: string): Promise<string | void>
  createFolder(rel: string): Promise<void>
  rename(fromRel: string, toRel: string): Promise<void>
  trash(rel: string): Promise<void>
  revealInFinder(rel: string): Promise<void>
  onVaultChanged(cb: (e: VaultChangeEvent) => void): () => void
  // github
  ghStatus(): Promise<GhStatus>
  ghInstall(): Promise<boolean>
  ghLogin(): Promise<boolean>
  ghListRepos(): Promise<RemoteRepo[]>
  ghCloneDialog(nameWithOwner: string): Promise<VaultInfo | null>
  gitStatus(): Promise<GitStatus>
  gitInit(): Promise<void>
  ghCreateRepo(name: string, isPrivate: boolean): Promise<SyncResult>
  sync(options: SyncOptions): Promise<SyncResult>
  checkRemote(): Promise<RemoteCheck>
  onProcessLog(cb: (log: ProcessLog) => void): () => void
  /** device code do `gh auth login --web`, para mostrar ao usuário */
  onGhLoginCode(cb: (code: string) => void): () => void
  // misc
  openExternal(url: string): Promise<void>
  onMenu(cb: (action: MenuAction) => void): () => void
}

export type MenuAction =
  | 'new-sketch'
  | 'new-folder'
  | 'close-tab'
  | 'open-vault'
  | 'sync'
  | 'toggle-theme'
  | 'toggle-sidebar'
  | 'toggle-mode'
  | 'next-tab'
  | 'prev-tab'

export const IPC = {
  openVaultDialog: 'vault:open-dialog',
  createVaultDialog: 'vault:create-dialog',
  openVault: 'vault:open',
  getVault: 'vault:get',
  listTree: 'vault:list-tree',
  readFile: 'vault:read',
  writeFile: 'vault:write',
  createFolder: 'vault:mkdir',
  rename: 'vault:rename',
  trash: 'vault:trash',
  reveal: 'vault:reveal',
  vaultChanged: 'vault:changed',
  ghStatus: 'gh:status',
  ghInstall: 'gh:install',
  ghLogin: 'gh:login',
  ghLoginCode: 'gh:login-code',
  ghListRepos: 'gh:list-repos',
  ghCloneDialog: 'gh:clone-dialog',
  gitStatus: 'git:status',
  gitInit: 'git:init',
  ghCreateRepo: 'gh:create-repo',
  sync: 'git:sync',
  checkRemote: 'git:check-remote',
  processLog: 'proc:log',
  openExternal: 'app:open-external',
  menu: 'app:menu'
} as const

export function newDocument(mode: EditorMode = 'visual'): HeftDocument {
  const now = new Date().toISOString()
  return {
    type: HEFT_TYPE,
    version: HEFT_VERSION,
    id: cryptoId(),
    mode,
    markdown: '',
    canvas: { elements: [], appState: {}, files: {} },
    boards: {},
    createdAt: now,
    updatedAt: now
  }
}

/** Lê JSON do disco tolerando arquivos antigos/incompletos. */
export function parseDocument(raw: string): HeftDocument {
  let data: Partial<HeftDocument> = {}
  try {
    data = raw.trim() ? JSON.parse(raw) : {}
  } catch {
    data = {}
  }
  const base = newDocument()
  const boards: Record<string, BoardData> =
    data.boards && typeof data.boards === 'object' ? { ...data.boards } : {}
  // v1 -> v2: o board único com conteúdo vira um board órfão; o editor visual o
  // posiciona no canvas na primeira abertura (boards sem elemento são posicionados).
  const legacy = data.board
  if (!data.boards && legacy && Array.isArray(legacy.lists) && legacy.lists.some((l) => l.cards?.length)) {
    boards[cryptoId()] = { ...legacy, title: legacy.title || 'Board', lists: legacy.lists }
  }
  const { board: _legacyBoard, visualView: _legacyView, ...rest } = data
  void _legacyBoard
  void _legacyView
  return {
    ...base,
    ...rest,
    type: HEFT_TYPE,
    version: HEFT_VERSION,
    canvas: { ...base.canvas, ...(data.canvas ?? {}) },
    boards
  }
}

/** Board novo com as três listas padrão. */
export function newBoard(title = 'Board'): BoardData {
  return {
    title,
    lists: [
      { id: cryptoId(), title: 'A fazer', cards: [], color: 'blue' },
      { id: cryptoId(), title: 'Fazendo', cards: [], color: 'yellow' },
      { id: cryptoId(), title: 'Feito', cards: [], color: 'green' }
    ]
  }
}

export function serializeDocument(doc: HeftDocument): string {
  return JSON.stringify({ ...doc, updatedAt: new Date().toISOString() }, null, 2) + '\n'
}

export function cryptoId(): string {
  const g = globalThis as { crypto?: { randomUUID?: () => string } }
  if (g.crypto?.randomUUID) return g.crypto.randomUUID()
  return Math.random().toString(36).slice(2) + Date.now().toString(36)
}

/** "pasta/Meu Sketch.heft.json" -> "Meu Sketch" */
export function titleFromPath(rel: string): string {
  const base = rel.split('/').pop() ?? rel
  return base.endsWith(HEFT_EXT) ? base.slice(0, -HEFT_EXT.length) : base.replace(/\.[^.]+$/, '')
}

export function isHeftFile(rel: string): boolean {
  return rel.endsWith(HEFT_EXT)
}

/** Arquivo Markdown puro (`.md`): aparece na árvore e abre só no editor Markdown. */
export function isMarkdownFile(rel: string): boolean {
  return /\.(md|markdown)$/i.test(rel)
}

/** Arquivos que o vault mostra e abre: sketches `.heft.json` e Markdown puro. */
export function isVaultFile(rel: string): boolean {
  return isHeftFile(rel) || isMarkdownFile(rel)
}

/** Extensão a preservar ao renomear: ".heft.json", ".md"... */
export function fileExt(rel: string): string {
  if (isHeftFile(rel)) return HEFT_EXT
  const m = /\.[^./]+$/.exec(rel)
  return m ? m[0] : ''
}

/** Documento em memória para um `.md` puro: só o texto importa; o resto não é gravado. */
export function markdownDocument(raw: string): HeftDocument {
  return { ...newDocument('markdown'), markdown: raw }
}

/** Extrai alvos de [[wikilinks]] de um texto. `[[Nome|apelido]]` -> "Nome". */
export function extractWikilinks(text: string): string[] {
  const out: string[] = []
  const re = /\[\[([^\[\]|#]+)(?:#[^\[\]|]*)?(?:\|[^\[\]]*)?\]\]/g
  let m: RegExpExecArray | null
  while ((m = re.exec(text))) out.push(m[1].trim())
  return out
}
