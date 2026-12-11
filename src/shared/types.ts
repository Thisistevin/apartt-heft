// Contrato compartilhado entre main, preload e renderer.
// Mudanças aqui afetam o formato dos arquivos no disco: mantenha retrocompatível.

export const HEFT_EXT = '.heft.json'
export const HEFT_TYPE = 'apartt-heft'
export const HEFT_VERSION = 1

export type EditorMode = 'visual' | 'markdown'
export type VisualView = 'canvas' | 'board'

export interface BoardCard {
  id: string
  title: string
  description?: string
  /** cores livres em hex, ex.: "#e03131" */
  labels?: string[]
  done?: boolean
}

export interface BoardList {
  id: string
  title: string
  cards: BoardCard[]
}

export interface BoardData {
  lists: BoardList[]
}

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
  visualView: VisualView
  markdown: string
  canvas: CanvasData
  board: BoardData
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
  writeFile(rel: string, content: string): Promise<void>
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
  sync(): Promise<SyncResult>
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
    visualView: 'canvas',
    markdown: '',
    canvas: { elements: [], appState: {}, files: {} },
    board: {
      lists: [
        { id: cryptoId(), title: 'A fazer', cards: [] },
        { id: cryptoId(), title: 'Fazendo', cards: [] },
        { id: cryptoId(), title: 'Feito', cards: [] }
      ]
    },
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
  return {
    ...base,
    ...data,
    type: HEFT_TYPE,
    canvas: { ...base.canvas, ...(data.canvas ?? {}) },
    board: data.board && Array.isArray(data.board.lists) ? data.board : base.board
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

/** Extrai alvos de [[wikilinks]] de um texto. `[[Nome|apelido]]` -> "Nome". */
export function extractWikilinks(text: string): string[] {
  const out: string[] = []
  const re = /\[\[([^\[\]|#]+)(?:#[^\[\]|]*)?(?:\|[^\[\]]*)?\]\]/g
  let m: RegExpExecArray | null
  while ((m = re.exec(text))) out.push(m[1].trim())
  return out
}
