import { useCallback, useEffect, useRef, useState } from 'react'
import type { ProcessLog } from '@shared/types'

export interface LogLine extends ProcessLog {
  id: number
}

export interface ProcessLogApi {
  lines: LogLine[]
  clear: () => void
}

/** Acumula a saída dos processos longos (gh, git) enviada pelo main. */
export function useProcessLog(): ProcessLogApi {
  const [lines, setLines] = useState<LogLine[]>([])
  const seq = useRef(0)

  useEffect(
    () =>
      window.heft.onProcessLog((log) => {
        const id = ++seq.current
        setLines((prev) => {
          const next = [...prev, { ...log, id }]
          return next.length > 1000 ? next.slice(-800) : next
        })
      }),
    []
  )

  const clear = useCallback(() => setLines([]), [])
  return { lines, clear }
}
