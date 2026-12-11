import { useEffect, useRef } from 'react'
import type { LogLine } from '../lib/useProcessLog'

export default function LogView({
  lines,
  empty = 'Nada por aqui ainda.',
  className = ''
}: {
  lines: LogLine[]
  empty?: string
  className?: string
}): React.JSX.Element {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = ref.current
    if (el) el.scrollTop = el.scrollHeight
  }, [lines])
  return (
    <div ref={ref} className={`logview ${className}`}>
      {lines.length === 0 && <div className="log-empty">{empty}</div>}
      {lines.map((l) => (
        <pre key={l.id} className={`log-line ${l.stream}`}>
          {l.text.replace(/\n$/, '')}
        </pre>
      ))}
    </div>
  )
}
