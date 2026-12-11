import { HEFT_EXT, isVaultFile, type TreeNode } from '@shared/types'

export const dirname = (p: string): string => {
  const i = p.lastIndexOf('/')
  return i < 0 ? '' : p.slice(0, i)
}

export const basename = (p: string): string => p.slice(p.lastIndexOf('/') + 1)

export const joinPath = (dir: string, name: string): string => (dir ? `${dir}/${name}` : name)

/** `p` é `dir` ou está dentro dele? (dir vazio = raiz) */
export function isInside(p: string, dir: string): boolean {
  return dir === '' || p === dir || p.startsWith(dir + '/')
}

/** Se `p` está em `from` (ou é `from`), devolve o novo caminho em `to`; senão null. */
export function remapPath(p: string, from: string, to: string): string | null {
  if (p === from) return to
  if (p.startsWith(from + '/')) return to + p.slice(from.length)
  return null
}

/** Remove caracteres inválidos em nomes de arquivo/pasta. */
export function sanitizeName(s: string): string {
  return s
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+/, '')
    .trim()
}

const collator = new Intl.Collator('pt-BR', { numeric: true, sensitivity: 'base' })

/** AGENTS.md é para agentes de IA: fica fora da árvore e das sugestões de link. */
function isHiddenFile(name: string): boolean {
  return name.toLowerCase() === 'agents.md'
}

/** Só pastas, sketches .heft.json e arquivos .md; pastas primeiro, ordem natural. */
export function visibleTree(nodes: TreeNode[]): TreeNode[] {
  const out: TreeNode[] = []
  for (const n of nodes) {
    if (n.name.startsWith('.')) continue
    if (n.kind === 'dir') out.push({ ...n, children: visibleTree(n.children ?? []) })
    else if (isVaultFile(n.path) && !isHiddenFile(n.name)) out.push(n)
  }
  return out.sort((a, b) =>
    a.kind !== b.kind ? (a.kind === 'dir' ? -1 : 1) : collator.compare(a.name, b.name)
  )
}

/** Todos os caminhos (minúsculos, p/ checar colisão em FS case-insensitive). */
export function allPathsLower(nodes: TreeNode[], acc = new Set<string>()): Set<string> {
  for (const n of nodes) {
    acc.add(n.path.toLowerCase())
    if (n.children) allPathsLower(n.children, acc)
  }
  return acc
}

/** Caminhos de todos os arquivos abríveis (sketches e .md). */
export function sketchList(nodes: TreeNode[], acc: string[] = []): string[] {
  for (const n of nodes) {
    if (n.kind === 'file' && isVaultFile(n.path) && !isHiddenFile(n.name)) acc.push(n.path)
    else if (n.children) sketchList(n.children, acc)
  }
  return acc
}

export function findNode(nodes: TreeNode[], path: string): TreeNode | null {
  for (const n of nodes) {
    if (n.path === path) return n
    if (n.children && path.startsWith(n.path + '/')) {
      const hit = findNode(n.children, path)
      if (hit) return hit
    }
  }
  return null
}

/** "Sem título.heft.json", depois "Sem título 2.heft.json"... */
export function uniquePath(taken: Set<string>, dir: string, base: string, ext = HEFT_EXT): string {
  let n = 1
  for (;;) {
    const name = n === 1 ? base : `${base} ${n}`
    const p = joinPath(dir, name + ext)
    if (!taken.has(p.toLowerCase())) return p
    n++
  }
}
