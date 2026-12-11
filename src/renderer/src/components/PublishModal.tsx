import { useEffect, useState } from 'react'
import type { GhStatus, VaultInfo } from '@shared/types'
import { flushAll } from '../lib/docStore'
import { errMessage } from '../lib/errors'
import type { ProcessLogApi } from '../lib/useProcessLog'
import LogView from './LogView'
import Modal from './ui/Modal'
import { useUi } from './ui/UiProvider'

interface Props {
  vault: VaultInfo
  log: ProcessLogApi
  onClose: () => void
  /** gh ausente ou sem login: abre o fluxo Conectar GitHub */
  onNeedConnect: () => void
  onPublished: () => void
}

export default function PublishModal({ vault, log, onClose, onNeedConnect, onPublished }: Props): React.JSX.Element {
  const ui = useUi()
  const [status, setStatus] = useState<GhStatus | null>(null)
  const [statusError, setStatusError] = useState<string | null>(null)
  const [name, setName] = useState(() => vault.name.trim().replace(/\s+/g, '-').replace(/[^\w.-]/g, ''))
  const [isPrivate, setIsPrivate] = useState(true)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let off = false
    window.heft
      .ghStatus()
      .then((s) => !off && setStatus(s))
      .catch((e) => !off && setStatusError(errMessage(e)))
    return () => {
      off = true
    }
  }, [])

  const ready = !!status?.ghInstalled && !!status.loggedIn

  const publish = async (): Promise<void> => {
    const repo = name.trim()
    if (!repo) return
    log.clear()
    setBusy(true)
    try {
      await flushAll()
      await window.heft.gitInit()
      const r = await window.heft.ghCreateRepo(repo, isPrivate)
      ui.toast(r.message || (r.ok ? 'Repositório publicado.' : 'Não foi possível publicar.'), r.ok ? 'success' : 'error')
      if (r.ok) {
        onPublished()
        onClose()
      }
    } catch (e) {
      ui.toast(`Não foi possível publicar: ${errMessage(e)}`, 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      title="Publicar no GitHub"
      width={480}
      onClose={onClose}
      dismissable={!busy}
      footer={
        ready ? (
          <>
            <button className="btn" onClick={onClose} disabled={busy}>
              Cancelar
            </button>
            <button className="btn primary" onClick={() => void publish()} disabled={busy || !name.trim()}>
              {busy ? 'Publicando…' : 'Publicar'}
            </button>
          </>
        ) : undefined
      }
    >
      {statusError && <p className="modal-text error">{statusError}</p>}
      {!status && !statusError && <p className="modal-text muted">Verificando o GitHub CLI…</p>}
      {status && !ready && (
        <>
          <p className="modal-text">
            Para publicar este vault é preciso ter o GitHub CLI instalado e estar conectado ao GitHub.
          </p>
          <div className="row">
            <button className="btn primary" onClick={onNeedConnect}>
              Conectar GitHub
            </button>
            <button className="btn" onClick={onClose}>
              Cancelar
            </button>
          </div>
        </>
      )}
      {ready && (
        <>
          <p className="modal-text">
            Cria um repositório em <strong>{status?.user}</strong> com o conteúdo de "{vault.name}" e liga a
            sincronização.
          </p>
          <label className="field">
            <span>Nome do repositório</span>
            <input
              value={name}
              autoFocus
              spellCheck={false}
              disabled={busy}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && void publish()}
            />
          </label>
          <label className="check">
            <input type="checkbox" checked={isPrivate} disabled={busy} onChange={(e) => setIsPrivate(e.target.checked)} />
            <span>Repositório privado</span>
          </label>
          {busy && <LogView lines={log.lines} className="in-modal" />}
        </>
      )}
    </Modal>
  )
}
