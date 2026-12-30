import { isVaultFile, type TreeNode } from '@shared/types'
import { EngineError } from './types'

export function isVaultPath(path: string): boolean {
  return isVaultFile(path) && path.split('/').every((part) =>
    part && !part.startsWith('.') && part !== 'node_modules' && !part.includes('\0'))
}

export function checkPath(path: string): void {
  if (!isVaultPath(path)) throw new EngineError('not-found', 'Caminho de arquivo inválido.')
}

export function checkRepository(nwo: string): string {
  const parts = nwo.trim().split('/')
  if (parts.length !== 2 || !/^[a-z\d-]+$/i.test(parts[0]) ||
      !/^[a-z\d_.-]+$/i.test(parts[1]) || parts[1] === '.' || parts[1] === '..') {
    throw new EngineError('not-found', 'Use o formato dono/repositório.')
  }
  return parts.join('/')
}

export async function blobSha(text: string): Promise<string> {
  if (/[\uD800-\uDFFF]/u.test(text)) {
    throw new EngineError('other', 'O texto contém um caractere que não pode ser gravado em UTF-8.')
  }
  const encoder = new TextEncoder()
  const bytes = encoder.encode(text)
  const header = encoder.encode(`blob ${bytes.length}\0`)
  const blob = new Uint8Array(header.length + bytes.length)
  blob.set(header)
  blob.set(bytes, header.length)
  const digest = await crypto.subtle.digest('SHA-1', blob)
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

export function makeTree(paths: Iterable<string>): TreeNode[] {
  const root: TreeNode[] = []
  const directories = new Map<string, TreeNode[]>()
  for (const path of paths) {
    const parts = path.split('/')
    const name = parts.pop()!
    let children = root
    let parent = ''
    for (const part of parts) {
      parent = parent ? `${parent}/${part}` : part
      let directory = directories.get(parent)
      if (!directory) {
        directory = []
        children.push({ name: part, path: parent, kind: 'dir', children: directory })
        directories.set(parent, directory)
      }
      children = directory
    }
    children.push({ name, path, kind: 'file' })
  }
  for (const children of [root, ...directories.values()]) {
    children.sort((a, b) => a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === 'dir' ? -1 : 1)
  }
  return root
}
