// Criar arquivos e listar pastas do vault.
import { allPathsLower, joinPath, sanitizeName } from '@renderer/lib/paths'
import { HEFT_EXT, cryptoId, newBoard, newDocument, serializeDocument, type TreeNode } from '@shared/types'
import type { MobileEngine } from '../engine/types'
import type { ViewMode } from './doc'
import { setMode } from './prefs'

export type NewKind = 'note' | 'board'

export function folderList(nodes: TreeNode[], out: string[] = []): string[] {
  for (const n of nodes) {
    if (n.kind !== 'dir') continue
    out.push(n.path)
    folderList(n.children ?? [], out)
  }
  return out
}

export async function takenPaths(engine: MobileEngine): Promise<Set<string>> {
  return allPathsLower(await engine.listTree())
}

/** Cria uma Nota ou um Board. Nunca grava por cima de um arquivo existente. */
export async function createFile(
  engine: MobileEngine,
  nwo: string,
  kind: NewKind,
  dir: string,
  name: string
): Promise<string> {
  const clean = sanitizeName(name)
  if (!clean) throw new Error('Dê um nome ao arquivo.')
  const path = joinPath(dir, clean + HEFT_EXT)
  if ((await takenPaths(engine)).has(path.toLowerCase())) throw new Error('Já existe um arquivo com esse nome nessa pasta.')
  const doc = newDocument(kind === 'board' ? 'visual' : 'markdown')
  // sem elemento no canvas: o app de desktop posiciona o board sozinho
  if (kind === 'board') doc.boards = { [cryptoId()]: newBoard(clean) }
  // `seen` vazio: se o sync criar o mesmo caminho nesse meio tempo, a outra versão é preservada
  await engine.writeFile(path, serializeDocument(doc), '')
  const mode: ViewMode = kind === 'board' ? 'board' : 'text'
  setMode(nwo, path, mode)
  return path
}
