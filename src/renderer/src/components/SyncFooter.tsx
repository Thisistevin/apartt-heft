import type { GitStatus } from '@shared/types'
import { IconBranch, IconDown, IconLog, IconSync, IconUp } from './Icons'

interface Props {
  status: GitStatus | null
  syncing: boolean
  /** arquivos que mudaram aqui e no GitHub */
  conflicts: number
  logOpen: boolean
  onSync: () => void
  onToggleLog: () => void
}

export default function SyncFooter({ status, syncing, conflicts, logOpen, onSync, onToggleLog }: Props): React.JSX.Element {
  let label: React.ReactNode
  let hint: string

  if (!status) {
    label = <span className="muted">Git indisponível</span>
    hint = 'Tentar sincronizar'
  } else if (!status.isRepo || !status.hasRemote) {
    label = (
      <span>
        {status.isRepo ? 'Só local' : 'Sem versionamento'} <span className="muted">· publicar no GitHub</span>
      </span>
    )
    hint = 'Publicar no GitHub'
  } else {
    label = (
      <span className="git-line">
        <IconBranch />
        <span className="git-branch">{status.branch ?? '—'}</span>
        {conflicts > 0 && (
          <span className="git-pill danger" title="Arquivos alterados aqui e no GitHub: sincronize para escolher">
            {conflicts} {conflicts === 1 ? 'conflito' : 'conflitos'}
          </span>
        )}
        {status.dirty > 0 && (
          <span className="git-pill" title="Arquivos com alterações">
            {status.dirty} {status.dirty === 1 ? 'alteração' : 'alterações'}
          </span>
        )}
        {status.ahead > 0 && (
          <span className="git-pill accent" title="Commits para enviar">
            <IconUp />
            {status.ahead}
          </span>
        )}
        {status.behind > 0 && (
          <span className="git-pill accent" title="Commits para baixar">
            <IconDown />
            {status.behind}
          </span>
        )}
        {status.dirty === 0 && status.ahead === 0 && status.behind === 0 && (
          <span className="git-ok">em dia</span>
        )}
      </span>
    )
    hint = 'Sincronizar com o GitHub'
  }

  return (
    <footer className="sync-footer">
      <button className={'sync-main' + (status?.isRepo && status.hasRemote ? ' linked' : '')} onClick={onSync} disabled={syncing} title={hint}>
        <span className={'sync-ico' + (syncing ? ' spin' : '')}>
          <IconSync />
        </span>
        <span className="sync-label">{syncing ? 'Sincronizando…' : label}</span>
      </button>
      <button
        className={'ibtn' + (logOpen ? ' on' : '')}
        onClick={onToggleLog}
        title="Mostrar/ocultar log"
        aria-label="Log"
      >
        <IconLog />
      </button>
    </footer>
  )
}
