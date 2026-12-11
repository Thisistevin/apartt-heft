import { isMarkdownFile, markdownDocument, parseDocument, serializeDocument, type HeftDocument } from '@shared/types'

/** Janela em que eventos do watcher num caminho são considerados eco da nossa escrita. */
const SELF_WINDOW_MS = 1000

const lastWrite = new Map<string, number>()
const inflight = new Map<string, Promise<void>>()

/** Escreve o documento; escritas no mesmo caminho são serializadas. */
export function saveDoc(path: string, doc: HeftDocument): Promise<void> {
  const prev = inflight.get(path) ?? Promise.resolve()
  const p = prev
    .catch(() => undefined)
    .then(async () => {
      lastWrite.set(path, Date.now())
      try {
        await window.heft.writeFile(path, isMarkdownFile(path) ? doc.markdown : serializeDocument(doc))
      } finally {
        lastWrite.set(path, Date.now())
      }
    })
  inflight.set(path, p)
  const clear = (): void => {
    if (inflight.get(path) === p) inflight.delete(path)
  }
  p.then(clear, clear)
  return p
}

/** Lê o documento, esperando uma escrita pendente nesse caminho terminar. */
export async function loadDoc(path: string): Promise<HeftDocument> {
  await inflight.get(path)?.catch(() => undefined)
  const raw = await window.heft.readFile(path)
  return isMarkdownFile(path) ? markdownDocument(raw) : parseDocument(raw)
}

export function isSelfWrite(path: string): boolean {
  return inflight.has(path) || Date.now() - (lastWrite.get(path) ?? 0) < SELF_WINDOW_MS
}

/** Impressão digital do documento ignorando `updatedAt` (para detectar mudança real). */
export function fingerprint(doc: HeftDocument): string {
  return JSON.stringify({ ...doc, id: '', createdAt: '', updatedAt: '' })
}

// ---- registro dos hosts de editor montados (um por vez, na prática) ----

export interface HostHandle {
  path: string
  flush(): Promise<void>
  /** descarta alterações pendentes (arquivo foi excluído) */
  cancel(): void
  toggleMode(): void
}

const hosts = new Set<HostHandle>()

export function registerHost(h: HostHandle): () => void {
  hosts.add(h)
  return () => {
    hosts.delete(h)
  }
}

/** Grava tudo que estiver pendente e espera as escritas em andamento. */
export async function flushAll(): Promise<void> {
  await Promise.all([...hosts].map((h) => h.flush()))
  await Promise.all([...inflight.values()].map((p) => p.catch(() => undefined)))
}

export function cancelUnder(path: string): void {
  for (const h of hosts) if (h.path === path || h.path.startsWith(path + '/')) h.cancel()
}

export function toggleActiveMode(): void {
  for (const h of hosts) h.toggleMode()
}
