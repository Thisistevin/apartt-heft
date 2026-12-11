import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { GhStatus, RemoteRepo, VaultInfo } from '@shared/types'
import { flushAll } from '../lib/docStore'
import { errMessage } from '../lib/errors'
import type { ProcessLogApi } from '../lib/useProcessLog'
import LogView from './LogView'
import Modal from './ui/Modal'
import { useUi } from './ui/UiProvider'
import { IconCopy, IconLock, IconSearch } from './Icons'

interface Props {
  log: ProcessLogApi
  onClose: () => void
  /** vault aberto depois de clonar um repositório */
  onVault: (v: VaultInfo) => void
  /** só autenticar: ao ficar logado chama onLoggedIn e não lista repositórios */
  loginOnly?: boolean
  onLoggedIn?: () => void
}

type Busy = 'install' | 'login' | 'clone' | null

export default function GithubModal({ log, onClose, onVault, loginOnly, onLoggedIn }: Props): React.JSX.Element {
  const ui = useUi()
  const [status, setStatus] = useState<GhStatus | null>(null)
  const [statusError, setStatusError] = useState<string | null>(null)
  const [busy, setBusy] = useState<Busy>(null)
  const [code, setCode] = useState<string | null>(null)
  const [repos, setRepos] = useState<RemoteRepo[] | null>(null)
  const [reposError, setReposError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [cloning, setCloning] = useState<string | null>(null)
  const loggedInNotified = useRef(false)
  const onLoggedInRef = useRef(onLoggedIn)
  onLoggedInRef.current = onLoggedIn

  const refreshStatus = useCallback(async (): Promise<GhStatus | null> => {
    try {
      const s = await window.heft.ghStatus()
      setStatus(s)
      setStatusError(null)
      return s
    } catch (e) {
      setStatusError(errMessage(e))
      return null
    }
  }, [])

  useEffect(() => {
    void refreshStatus()
  }, [refreshStatus])

  useEffect(() => window.heft.onGhLoginCode(setCode), [])

  // logado: avisa (modo só-login) ou carrega os repositórios
  const loggedIn = !!status?.loggedIn
  useEffect(() => {
    if (!loggedIn) return
    if (loginOnly) {
      if (!loggedInNotified.current) {
        loggedInNotified.current = true
        onLoggedInRef.current?.()
      }
      return
    }
    if (repos !== null || reposError !== null) return
    let off = false
    void window.heft
      .ghListRepos()
      .then((r) => !off && setRepos(r))
      .catch((e) => !off && setReposError(errMessage(e)))
    return () => {
      off = true
    }
  }, [loggedIn, loginOnly, repos, reposError])

  const install = async (): Promise<void> => {
    log.clear()
    setBusy('install')
    try {
      const ok = await window.heft.ghInstall()
      if (!ok) ui.toast('A instalação do GitHub CLI não terminou. Veja o log.', 'error')
    } catch (e) {
      ui.toast(`Falha ao instalar o GitHub CLI: ${errMessage(e)}`, 'error')
    } finally {
      setBusy(null)
      void refreshStatus()
    }
  }

  const login = async (): Promise<void> => {
    log.clear()
    setCode(null)
    setBusy('login')
    try {
      const ok = await window.heft.ghLogin()
      if (!ok) ui.toast('O login no GitHub não foi concluído.', 'error')
    } catch (e) {
      ui.toast(`Falha no login: ${errMessage(e)}`, 'error')
    } finally {
      setBusy(null)
      setCode(null)
      void refreshStatus()
    }
  }

  const clone = async (nwo: string): Promise<void> => {
    log.clear()
    setBusy('clone')
    setCloning(nwo)
    try {
      await flushAll()
      const v = await window.heft.ghCloneDialog(nwo)
      if (v) {
        onVault(v)
        onClose()
      }
    } catch (e) {
      ui.toast(`Não foi possível clonar: ${errMessage(e)}`, 'error')
    } finally {
      setBusy(null)
      setCloning(null)
    }
  }

  const copyCode = async (): Promise<void> => {
    if (!code) return
    try {
      await navigator.clipboard.writeText(code)
      ui.toast('Código copiado.', 'success', { ms: 2000 })
    } catch {
      ui.toast('Não foi possível copiar. Selecione o código e copie manualmente.', 'error')
    }
  }

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!repos) return []
    return q
      ? repos.filter((r) => `${r.nameWithOwner} ${r.description ?? ''}`.toLowerCase().includes(q))
      : repos
  }, [repos, query])

  let body: React.ReactNode
  if (statusError) {
    body = (
      <>
        <p className="modal-text error">Não foi possível verificar o GitHub CLI: {statusError}</p>
        <button className="btn" onClick={() => void refreshStatus()}>
          Tentar de novo
        </button>
      </>
    )
  } else if (!status) {
    body = <p className="modal-text muted">Verificando o GitHub CLI…</p>
  } else if (!status.ghInstalled) {
    body = (
      <>
        <p className="modal-text">
          O GitHub CLI (<code>gh</code>) não está instalado. Ele é usado para entrar na sua conta e sincronizar.
        </p>
        {!status.brewInstalled && (
          <p className="modal-text">
            O Homebrew também não foi encontrado, então não dá para instalar automaticamente.{' '}
            <a
              href="https://cli.github.com"
              onClick={(e) => {
                e.preventDefault()
                void window.heft.openExternal('https://cli.github.com')
              }}
            >
              Baixe em cli.github.com
            </a>{' '}
            e volte aqui.
          </p>
        )}
        <div className="row">
          <button
            className="btn primary"
            disabled={busy !== null || !status.brewInstalled}
            onClick={() => void install()}
          >
            {busy === 'install' ? 'Instalando…' : 'Instalar GitHub CLI'}
          </button>
          {!status.brewInstalled && (
            <button className="btn" onClick={() => void window.heft.openExternal('https://cli.github.com')}>
              Abrir cli.github.com
            </button>
          )}
          <button className="btn" onClick={() => void refreshStatus()} disabled={busy !== null}>
            Verificar de novo
          </button>
        </div>
        {(busy === 'install' || log.lines.length > 0) && <LogView lines={log.lines} className="in-modal" />}
      </>
    )
  } else if (!status.loggedIn) {
    body = (
      <>
        <p className="modal-text">Entre com a sua conta do GitHub para clonar e publicar vaults.</p>
        <div className="row">
          <button className="btn primary" disabled={busy !== null} onClick={() => void login()}>
            {busy === 'login' ? 'Aguardando login…' : 'Entrar com GitHub'}
          </button>
        </div>
        {code && (
          <div className="login-code">
            <p className="modal-text">
              Digite este código na página do GitHub que abriu no navegador:
            </p>
            <div className="code-row">
              <code className="big-code" aria-label="Código de login">
                {code}
              </code>
              <button className="btn" onClick={() => void copyCode()}>
                <IconCopy /> Copiar
              </button>
            </div>
            <button
              className="linklike"
              onClick={() => void window.heft.openExternal('https://github.com/login/device')}
            >
              Abrir github.com/login/device
            </button>
          </div>
        )}
        {(busy === 'login' || log.lines.length > 0) && <LogView lines={log.lines} className="in-modal" />}
      </>
    )
  } else if (loginOnly) {
    body = <p className="modal-text muted">Conectado como {status.user}.</p>
  } else {
    body = (
      <>
        <p className="modal-text">
          Conectado como <strong>{status.user}</strong>. Escolha um repositório para clonar como vault:
        </p>
        <label className="search">
          <IconSearch />
          <input
            type="search"
            placeholder="Buscar repositório…"
            value={query}
            autoFocus
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <div className="repo-list" role="listbox" aria-label="Repositórios">
          {reposError && <p className="modal-text error">{reposError}</p>}
          {!reposError && repos === null && <p className="modal-text muted">Carregando repositórios…</p>}
          {repos !== null && filtered.length === 0 && (
            <p className="modal-text muted">Nenhum repositório encontrado.</p>
          )}
          {filtered.map((r) => (
            <button
              key={r.nameWithOwner}
              role="option"
              aria-selected={false}
              className="repo"
              disabled={busy !== null}
              onClick={() => void clone(r.nameWithOwner)}
            >
              <span className="repo-name">
                {r.nameWithOwner}
                {r.isPrivate && (
                  <span className="repo-priv" title="Privado">
                    <IconLock />
                  </span>
                )}
              </span>
              {r.description && <span className="repo-desc">{r.description}</span>}
              {cloning === r.nameWithOwner && <span className="repo-desc">Clonando…</span>}
            </button>
          ))}
        </div>
        {busy === 'clone' && <LogView lines={log.lines} className="in-modal" />}
      </>
    )
  }

  return (
    <Modal title="Conectar GitHub" width={540} onClose={onClose} dismissable={busy === null}>
      {body}
    </Modal>
  )
}
