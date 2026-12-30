// Navegação pelo histórico do navegador: o gesto de voltar do iOS funciona sem mais nada.
// Os caminhos ficam no `history.state`, nunca na URL.
import { useCallback, useEffect, useRef, useState } from 'react'

export type Route =
  | { name: 'home' }
  | { name: 'file'; path: string }
  | { name: 'board'; path: string; boardId: string }
  | { name: 'settings' }
  | { name: 'repos' }
  | { name: 'connect' }

interface Entry {
  route: Route
  depth: number
}

export function useNav(): {
  route: Route
  go: (route: Route) => void
  back: () => void
  replace: (route: Route) => void
  reset: (route: Route) => void
} {
  const [route, setRoute] = useState<Route>({ name: 'home' })
  const depth = useRef(0)
  const pendingReset = useRef<Route | null>(null)

  const write = useCallback((next: Route, level: number, push: boolean) => {
    depth.current = level
    const entry: Entry = { route: next, depth: level }
    if (push) history.pushState(entry, '')
    else history.replaceState(entry, '')
    setRoute(next)
  }, [])

  useEffect(() => {
    write({ name: 'home' }, 0, false)
    const onPop = (e: PopStateEvent): void => {
      const next = pendingReset.current
      if (next) {
        pendingReset.current = null
        write(next, 0, false)
        return
      }
      const entry = e.state as Entry | null
      depth.current = entry?.depth ?? 0
      setRoute(entry?.route ?? { name: 'home' })
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [write])

  const go = useCallback((next: Route) => write(next, depth.current + 1, true), [write])
  const replace = useCallback((next: Route) => write(next, depth.current, false), [write])
  const back = useCallback(() => {
    if (depth.current > 0) history.back()
    else write({ name: 'home' }, 0, false)
  }, [write])
  const reset = useCallback(
    (next: Route) => {
      if (depth.current === 0) return write(next, 0, false)
      pendingReset.current = next
      history.go(-depth.current)
    },
    [write]
  )

  return { route, go, back, replace, reset }
}
