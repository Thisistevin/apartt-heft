import { useCallback, useEffect, useMemo, useState } from 'react'
import { KEYS, loadJson, saveJson } from './storage'
import { isInside, remapPath } from './paths'

interface TabsState {
  root: string | null
  tabs: string[]
  active: string | null
}

const EMPTY: TabsState = { root: null, tabs: [], active: null }

export interface TabsApi {
  tabs: string[]
  active: string | null
  /** o estado do vault atual já foi carregado do localStorage */
  ready: boolean
  open(path: string): void
  close(path: string): void
  move(from: number, to: number): void
  remap(from: string, to: string): void
  removeUnder(path: string): void
  prune(keep: (path: string) => boolean): void
  step(delta: 1 | -1): void
}

function pickNeighbor(tabs: string[], index: number): string | null {
  return tabs[index] ?? tabs[index - 1] ?? null
}

export function useTabs(root: string | null): TabsApi {
  const [st, setSt] = useState<TabsState>(EMPTY)

  useEffect(() => {
    if (!root) {
      setSt(EMPTY)
      return
    }
    const saved = loadJson<{ tabs?: unknown; active?: unknown }>(KEYS.tabs(root), {})
    const tabs = Array.isArray(saved.tabs)
      ? saved.tabs.filter((t): t is string => typeof t === 'string')
      : []
    const active = typeof saved.active === 'string' && tabs.includes(saved.active) ? saved.active : (tabs[0] ?? null)
    setSt({ root, tabs, active })
  }, [root])

  useEffect(() => {
    if (root && st.root === root) saveJson(KEYS.tabs(root), { tabs: st.tabs, active: st.active })
  }, [st, root])

  const update = useCallback(
    (fn: (s: TabsState) => TabsState) => setSt((s) => (s.root === root && root ? fn(s) : s)),
    [root]
  )

  const open = useCallback(
    (path: string) =>
      update((s) =>
        s.tabs.includes(path) ? { ...s, active: path } : { ...s, tabs: [...s.tabs, path], active: path }
      ),
    [update]
  )

  const close = useCallback(
    (path: string) =>
      update((s) => {
        const i = s.tabs.indexOf(path)
        if (i < 0) return s
        const tabs = s.tabs.filter((t) => t !== path)
        return { ...s, tabs, active: s.active === path ? pickNeighbor(tabs, i) : s.active }
      }),
    [update]
  )

  const move = useCallback(
    (from: number, to: number) =>
      update((s) => {
        if (from === to || from < 0 || from >= s.tabs.length) return s
        const tabs = [...s.tabs]
        const [item] = tabs.splice(from, 1)
        tabs.splice(Math.max(0, Math.min(to, tabs.length)), 0, item)
        return { ...s, tabs }
      }),
    [update]
  )

  const remap = useCallback(
    (from: string, to: string) =>
      update((s) => {
        const tabs = [...new Set(s.tabs.map((t) => remapPath(t, from, to) ?? t))]
        const active = s.active ? (remapPath(s.active, from, to) ?? s.active) : null
        return { ...s, tabs, active }
      }),
    [update]
  )

  const removeUnder = useCallback(
    (path: string) =>
      update((s) => {
        const tabs = s.tabs.filter((t) => !isInside(t, path))
        if (tabs.length === s.tabs.length) return s
        let active = s.active
        if (active && isInside(active, path)) {
          const i = s.tabs.indexOf(active)
          active = pickNeighbor(tabs, Math.min(i, tabs.length))
        }
        return { ...s, tabs, active }
      }),
    [update]
  )

  const prune = useCallback(
    (keep: (path: string) => boolean) =>
      update((s) => {
        const tabs = s.tabs.filter(keep)
        if (tabs.length === s.tabs.length) return s
        const active = s.active && tabs.includes(s.active) ? s.active : (tabs[0] ?? null)
        return { ...s, tabs, active }
      }),
    [update]
  )

  const step = useCallback(
    (delta: 1 | -1) =>
      update((s) => {
        if (s.tabs.length < 2) return s
        const i = s.active ? s.tabs.indexOf(s.active) : -1
        const n = s.tabs.length
        return { ...s, active: s.tabs[(i + delta + n) % n] }
      }),
    [update]
  )

  const current = st.root === root ? st : EMPTY
  return useMemo(
    () => ({
      tabs: current.tabs,
      active: current.active,
      ready: !!root && st.root === root,
      open,
      close,
      move,
      remap,
      removeUnder,
      prune,
      step
    }),
    [current.tabs, current.active, root, st.root, open, close, move, remap, removeUnder, prune, step]
  )
}
