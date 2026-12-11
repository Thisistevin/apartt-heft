import { useCallback, useEffect, useMemo, useState } from 'react'
import { KEYS, loadJson, saveJson } from './storage'
import { remapPath } from './paths'

/** Pastas expandidas na árvore, persistidas por vault. */
export function useExpanded(root: string | null): {
  expanded: Set<string>
  toggle(path: string): void
  /** expande a pasta e todos os ancestrais */
  reveal(dir: string): void
  /** acompanha renomear/mover pastas */
  remap(from: string, to: string): void
} {
  const [st, setSt] = useState<{ root: string | null; list: string[] }>({ root: null, list: [] })

  useEffect(() => {
    const saved = root ? loadJson<unknown>(KEYS.expanded(root), []) : []
    setSt({
      root,
      list: Array.isArray(saved) ? saved.filter((x): x is string => typeof x === 'string') : []
    })
  }, [root])

  useEffect(() => {
    if (root && st.root === root) saveJson(KEYS.expanded(root), st.list)
  }, [st, root])

  const expanded = useMemo(() => new Set(st.root === root ? st.list : []), [st, root])

  const toggle = useCallback(
    (path: string) =>
      setSt((s) => ({
        ...s,
        list: s.list.includes(path) ? s.list.filter((x) => x !== path) : [...s.list, path]
      })),
    []
  )

  const reveal = useCallback((dir: string) => {
    if (!dir) return
    const parts = dir.split('/')
    const chain = parts.map((_, i) => parts.slice(0, i + 1).join('/'))
    setSt((s) => {
      const missing = chain.filter((c) => !s.list.includes(c))
      return missing.length ? { ...s, list: [...s.list, ...missing] } : s
    })
  }, [])

  const remap = useCallback((from: string, to: string) => {
    setSt((s) => ({ ...s, list: s.list.map((p) => remapPath(p, from, to) ?? p) }))
  }, [])

  return { expanded, toggle, reveal, remap }
}
