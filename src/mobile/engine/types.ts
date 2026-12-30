// Contrato entre a interface do iPhone e o motor (cache local + API do GitHub).
import type { ConflictInfo, ConflictResolution, Device } from '@shared/sync'
import type { RemoteRepo, TreeNode } from '@shared/types'

export interface Account {
  login: string
}

export interface MobileVault {
  /** "dono/repositorio" */
  nwo: string
  name: string
  branch: string
}

export type SyncPhase = 'idle' | 'syncing' | 'offline' | 'auth' | 'error'

export interface EngineState {
  phase: SyncPhase
  /** arquivos com alteração ainda não enviada, conflitos incluídos */
  pending: number
  conflicts: ConflictInfo[]
  /** mensagem em pt-BR quando `phase` é `auth` ou `error` */
  message?: string
  lastSyncAt?: string
}

/** Erro com mensagem em pt-BR pronta para mostrar. Nunca contém o token. */
export class EngineError extends Error {
  constructor(
    readonly kind: 'auth' | 'offline' | 'rate-limit' | 'permission' | 'not-found' | 'empty-repo' | 'storage' | 'other',
    message: string
  ) {
    super(message)
    this.name = 'EngineError'
  }
}

export interface MobileEngine {
  /** Carrega sessão e vault do cache. Funciona offline. Chamar uma vez, antes do resto. */
  init(): Promise<{ account: Account | null; vault: MobileVault | null }>
  /** Valida o token no GitHub e só então o guarda no aparelho. */
  connect(token: string): Promise<Account>
  /** Apaga token e todo o cache. A interface confirma antes se `pending > 0`. */
  disconnect(): Promise<void>
  listRepos(): Promise<RemoteRepo[]>
  /** Abre e baixa o vault. Recusa trocar de vault enquanto houver alterações não enviadas. */
  openVault(nwo: string): Promise<MobileVault>

  device(): Device
  setDeviceName(name: string): Promise<void>

  /** Só arquivos do vault (`isVaultFile`) e as pastas que os contêm, na ordem do app de desktop. */
  listTree(): Promise<TreeNode[]>
  readFile(path: string): Promise<string>
  /**
   * Grava no cache e agenda o envio. Conteúdo igual (`sameContent`) não conta como alteração.
   * `seen` é o último texto que o editor leu ou gravou: se o sync trouxe outra versão desde então,
   * ela vai para uma cópia, cujo caminho é devolvido.
   */
  writeFile(path: string, text: string, seen?: string): Promise<string | void>
  /** Falha se o destino existir (comparação sem diferenciar maiúsculas). */
  rename(from: string, to: string): Promise<void>
  remove(path: string): Promise<void>

  state(): EngineState
  onState(cb: (state: EngineState) => void): () => void
  /** Caminhos cujo conteúdo mudou por causa do sync, nunca por `writeFile`. */
  onFilesChanged(cb: (paths: string[]) => void): () => void

  /**
   * Baixa o que mudou no GitHub, envia o que mudou aqui e registra conflitos em `state()`.
   * Um conflito nunca impede o envio dos outros arquivos. Chamadas simultâneas compartilham a
   * execução. Não lança erro: o resultado aparece em `state()`.
   */
  sync(): Promise<EngineState>
  /** Aplica a escolha e sincroniza. Se o GitHub mudou desde a pergunta, o conflito volta atualizado. */
  resolve(resolution: ConflictResolution): Promise<EngineState>
}
