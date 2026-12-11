import type { ProcessLogApi } from '../lib/useProcessLog'
import LogView from './LogView'
import { IconClose } from './Icons'

export default function LogDrawer({
  log,
  onClose
}: {
  log: ProcessLogApi
  onClose: () => void
}): React.JSX.Element {
  return (
    <section className="log-drawer" aria-label="Log de sincronização">
      <header>
        <h3>Log</h3>
        <span className="spacer" />
        <button className="btn small" onClick={log.clear}>
          Limpar
        </button>
        <button className="ibtn" onClick={onClose} title="Fechar log" aria-label="Fechar log">
          <IconClose />
        </button>
      </header>
      <LogView lines={log.lines} empty="Sem saída ainda. Sincronize ou instale algo para ver o log." />
    </section>
  )
}
