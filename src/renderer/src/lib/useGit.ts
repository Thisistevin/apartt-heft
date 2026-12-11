import { useCallback, useEffect, useRef, useState } from 'react'
import type { GitStatus } from '@shared/types'

export function useGit(root: string | null): {
  status: GitStatus | null
  refresh: () => Promise<GitStatus | null>
  schedule: (ms?: number) => void
} {
  const [status, setStatus] = useState<GitStatus | null>(null)
  const timer = useRef<number | undefined>(undefined)
  const rootRef = useRef(root)
  rootRef.current = root

  const refresh = useCallback(async (): Promise<GitStatus | null> => {
    const at = rootRef.current
    if (!at) return null
    try {
      const s = await window.heft.gitStatus()
      if (rootRef.current === at) setStatus(s)
      return s
    } catch {
      if (rootRef.current === at) setStatus(null)
      return null
    }
  }, [])

  /** agenda uma atualização (reinicia o contador se já houver uma) */
  const schedule = useCallback(
    (ms = 4000) => {
      window.clearTimeout(timer.current)
      timer.current = window.setTimeout(() => void refresh(), ms)
    },
    [refresh]
  )

  useEffect(() => {
    setStatus(null)
    if (root) void refresh()
    return () => window.clearTimeout(timer.current)
  }, [root, refresh])

  return { status, refresh, schedule }
}
