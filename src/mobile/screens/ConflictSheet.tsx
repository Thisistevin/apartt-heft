import type { ConflictChoice, ConflictInfo } from '@shared/sync'
import { titleFromPath } from '@shared/types'
import Sheet from '../ui/Sheet'
import { conflictChoices, conflictStory, formatWhen } from '../lib/labels'

interface Props {
  conflict: ConflictInfo
  busy: boolean
  onChoose: (choice: ConflictChoice) => void
  /** fechar só adia: o rodapé continua mostrando */
  onClose: () => void
}

export default function ConflictSheet({ conflict, busy, onChoose, onClose }: Props): React.JSX.Element {
  const when = formatWhen(conflict.remoteAt)
  return (
    <Sheet title="Duas versões" onClose={onClose}>
      <p className="hm-hand hm-big">{titleFromPath(conflict.path)}</p>
      <p>{conflictStory(conflict)}</p>
      <dl className="hm-facts">
        <dt>Aparelho</dt>
        <dd>{conflict.remoteDevice ?? 'Desconhecido'}</dd>
        {when && (
          <>
            <dt>Enviado em</dt>
            <dd>{when}</dd>
          </>
        )}
      </dl>
      <div className="hm-stack">
        {conflictChoices(conflict).map((c, i) => (
          <button
            key={c.choice}
            type="button"
            className={`hm-btn${i === 0 ? ' primary' : ''}`}
            disabled={busy}
            onClick={() => onChoose(c.choice)}
          >
            {c.label}
          </button>
        ))}
      </div>
      <p className="hm-muted" role="status">
        {busy ? 'Aplicando…' : 'Nada é apagado enquanto você não escolher.'}
      </p>
    </Sheet>
  )
}
