import { useCallback, useEffect, useState } from 'react'
import { errMessage } from '@renderer/lib/errors'
import { IconLock } from '@renderer/components/Icons'
import type { RemoteRepo } from '@shared/types'
import { useApp } from '../lib/context'
import { IconBack } from '../ui/Icons'

export default function Repos(): React.JSX.Element {
  const { engine, vault, back, onVaultOpened, signOut, state } = useApp()
  const [repos, setRepos] = useState<RemoteRepo[] | null>(null)
  const [query, setQuery] = useState('')
  const [error, setError] = useState('')
  const [opening, setOpening] = useState('')

  const load = useCallback(() => {
    setError('')
    setRepos(null)
    engine
      .listRepos()
      .then(setRepos)
      .catch((e: unknown) => setError(errMessage(e)))
  }, [engine])
  useEffect(load, [load])

  const open = async (nwo: string): Promise<void> => {
    setOpening(nwo)
    setError('')
    try {
      onVaultOpened(await engine.openVault(nwo))
    } catch (e) {
      setError(errMessage(e))
      setOpening('')
    }
  }

  const q = query.trim().toLowerCase()
  const shown = repos?.filter((r) => r.nameWithOwner.toLowerCase().includes(q))

  return (
    <main className="hm-page">
      {vault && (
        <button type="button" className="hm-icon" onClick={back} aria-label="Voltar">
          <IconBack />
        </button>
      )}
      <h1>Escolha o vault</h1>
      <input
        className="hm-input"
        type="search"
        value={query}
        placeholder="Buscar repositório"
        aria-label="Buscar repositório"
        autoCapitalize="none"
        autoCorrect="off"
        onChange={(e) => setQuery(e.target.value)}
      />
      {error && (
        <div role="alert">
          <p className="hm-error">{error}</p>
          <button type="button" className="hm-btn" onClick={load}>
            Tentar de novo
          </button>
        </div>
      )}
      {!repos && !error && <p className="hm-muted">Carregando repositórios…</p>}
      {shown?.length === 0 && (
        <p className="hm-muted">{q ? 'Nenhum repositório com esse nome.' : 'O token não dá acesso a nenhum repositório.'}</p>
      )}
      <ul className="hm-list">
        {shown?.map((r) => (
          <li key={r.nameWithOwner}>
            <button type="button" className="hm-row" disabled={!!opening} onClick={() => void open(r.nameWithOwner)}>
              <span className="hm-row-text">
                <strong>{r.nameWithOwner}</strong>
                <small>{opening === r.nameWithOwner ? 'Baixando…' : r.description}</small>
              </span>
              {r.isPrivate && (
                <span role="img" aria-label="Privado">
                  <IconLock />
                </span>
              )}
            </button>
          </li>
        ))}
      </ul>
      {!vault && (
        <button type="button" className="hm-btn ghost" disabled={state.pending > 0} onClick={() => void signOut()}>
          Usar outro token
        </button>
      )}
    </main>
  )
}
