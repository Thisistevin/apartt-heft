import { useApp } from '../lib/context'
import { syncLabel } from '../lib/labels'

/** Estado do sync em palavras; tocar sincroniza, abre o conflito ou pede o token. */
export default function SyncPill(): React.JSX.Element {
  const { state, sync, showConflicts, go } = useApp()
  const { text, tone } = syncLabel(state)
  return (
    <button
      type="button"
      className={`hm-pill ${tone}`}
      onClick={() => {
        if (state.phase === 'auth') go({ name: 'connect' })
        else if (state.conflicts.length) showConflicts()
        else void sync()
      }}
    >
      <span className="hm-dot" aria-hidden="true" />
      <span role="status">{text}</span>
    </button>
  )
}
