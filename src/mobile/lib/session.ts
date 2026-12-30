// Sessão de um arquivo aberto: guarda o texto em memória, grava com atraso e garante que uma
// mudança vinda do GitHub por baixo da edição nunca apague nenhuma das duas versões.
import { conflictCopyPath, sameContent } from '../../shared/sync'

export interface SessionIO {
  readFile(path: string): Promise<string>
  /** `seen`: o que o editor leu ou gravou por último; devolve o caminho da cópia da outra versão, se houve */
  writeFile(path: string, text: string, seen?: string): Promise<string | void>
  /** caminhos existentes no vault, em minúsculas */
  takenPaths(): Promise<Set<string>>
  deviceName(): string
}

export type SessionEvent =
  | { type: 'reload' }
  | { type: 'kept'; copy: string }
  | { type: 'gone'; copy?: string }
  | { type: 'error'; message: string }

const open = new Set<FileSession>()

/** Grava o que estiver pendente em qualquer arquivo aberto (ao esconder o app, antes de sincronizar). */
export function flushAll(): Promise<void> {
  return Promise.all([...open].map((s) => s.flush())).then(() => undefined)
}

/**
 * Antes de abrir um arquivo: espera o que outra sessão do mesmo caminho ainda está gravando.
 * Se a gravação falhou, devolve o rascunho dela para a sessão nova continuar de onde parou.
 */
export async function settle(path: string): Promise<{ base: string; text: string } | null> {
  let left: { base: string; text: string } | null = null
  for (const old of [...open].filter((s) => s.path === path)) {
    await old.flush()
    if (old.dirty) left = old.draft()
    old.close()
  }
  return left
}

export class FileSession {
  /** conteúdo atual, com o que ainda não foi gravado */
  text: string
  /** muda quando o conteúdo é trocado por fora: o editor precisa remontar */
  revision = 0
  /** cada editor entrega por aqui o que ainda está só na tela */
  private readonly collectors = new Set<() => void>()
  private base: string
  private timer: ReturnType<typeof setTimeout> | null = null
  private queue: Promise<void> = Promise.resolve()
  private closed = false

  constructor(
    private readonly io: SessionIO,
    readonly path: string,
    initial: string,
    private readonly emit: (event: SessionEvent) => void,
    private readonly delay = 500
  ) {
    this.text = initial
    this.base = initial
    open.add(this)
  }

  get dirty(): boolean {
    return !sameContent(this.path, this.text, this.base)
  }

  draft(): { base: string; text: string } {
    return { base: this.base, text: this.text }
  }

  /** Registra um editor; devolve como desfazer. */
  onCollect(fn: () => void): () => void {
    this.collectors.add(fn)
    return () => void this.collectors.delete(fn)
  }

  collect(): void {
    for (const fn of [...this.collectors]) fn()
  }

  update(next: string): void {
    if (this.closed || next === this.text) return
    open.add(this)
    this.text = next
    if (this.timer) clearTimeout(this.timer)
    this.timer = setTimeout(() => void this.flush(), this.delay)
  }

  flush(): Promise<void> {
    if (this.closed) return this.queue
    this.collect()
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    return this.enqueue(() => this.write())
  }

  /** O motor avisou que este arquivo mudou no cache. */
  externalChange(): Promise<void> {
    if (this.closed) return this.queue
    this.collect()
    return this.enqueue(async () => {
      const current = await this.read()
      // o que foi digitado durante a leitura também conta
      this.collect()
      if (current !== null && sameContent(this.path, current, this.base)) return
      if (this.dirty) return this.write()
      if (current === null) return this.emit({ type: 'gone' })
      this.adopt(current)
      this.emit({ type: 'reload' })
    })
  }

  /**
   * Grava e deixa de ser uma sessão ativa. Uma alteração atrasada (painel fechando) ainda é aceita,
   * e o que não conseguiu gravar continua na fila de `flushAll`.
   */
  dispose(): Promise<void> {
    const done = this.flush()
    this.collectors.clear()
    return done.then(() => {
      if (!this.timer && !this.dirty) open.delete(this)
    })
  }

  /** Antes de renomear ou excluir: nada mais pode ser gravado neste caminho. */
  close(): void {
    this.closed = true
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    this.collectors.clear()
    open.delete(this)
  }

  private enqueue(job: () => Promise<void>): Promise<void> {
    this.queue = this.queue.then(job).catch((e: unknown) => {
      this.emit({ type: 'error', message: e instanceof Error ? e.message : String(e) })
    })
    return this.queue
  }

  /** `null` = o arquivo não existe mais. */
  private async read(): Promise<string | null> {
    try {
      return await this.io.readFile(this.path)
    } catch (e) {
      if (!(await this.io.takenPaths()).has(this.path.toLowerCase())) return null
      throw e
    }
  }

  private async write(): Promise<void> {
    if (!this.dirty) return
    const current = await this.read()
    if (current === null) return this.keepDeleted()
    // `base` é o que o editor conhece: se o sync trouxe outra versão, o motor a guarda numa cópia
    const snapshot = this.text
    const copy = await this.io.writeFile(this.path, snapshot, this.base)
    this.base = snapshot
    if (copy) this.emit({ type: 'kept', copy })
  }

  /** Apagado no GitHub durante a edição: o que foi escrito aqui vira um arquivo novo. */
  private async keepDeleted(): Promise<void> {
    const taken = await this.io.takenPaths()
    const copy = conflictCopyPath(this.path, this.io.deviceName(), new Date(), (p) => taken.has(p.toLowerCase()))
    this.collect()
    let saved = ''
    // o que for digitado enquanto a cópia é gravada também entra nela
    do {
      const snapshot = this.text
      await this.io.writeFile(copy, snapshot, saved)
      saved = snapshot
      this.collect()
    } while (this.text !== saved)
    this.adopt('')
    this.emit({ type: 'gone', copy })
  }

  private adopt(content: string): void {
    this.text = content
    this.base = content
    this.revision++
  }
}
