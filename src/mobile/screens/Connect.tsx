import { useState } from 'react'
import { errMessage } from '@renderer/lib/errors'
import { useApp } from '../lib/context'
import { IconBack } from '../ui/Icons'

const NEW_TOKEN = 'https://github.com/settings/personal-access-tokens/new'

export default function Connect({ canGoBack }: { canGoBack: boolean }): React.JSX.Element {
  const { engine, onSignedIn, back } = useApp()
  const [token, setToken] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const submit = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    if (!token.trim() || busy) return
    setBusy(true)
    setError('')
    try {
      await engine.connect(token.trim())
      setToken('')
      await onSignedIn()
    } catch (err) {
      setError(errMessage(err))
      setBusy(false)
    }
  }

  return (
    <main className="hm-page">
      {canGoBack && (
        <button type="button" className="hm-icon" onClick={back} aria-label="Voltar">
          <IconBack />
        </button>
      )}
      <h1>Conectar ao GitHub</h1>
      <p>O Heft usa um token que só enxerga o repositório do seu vault. Ele fica guardado neste iPhone.</p>
      <ol className="hm-steps">
        <li>
          <span>
            Crie um <strong>token fine-grained</strong>. Em <em>Repository access</em>, escolha{' '}
            <em>Only select repositories</em> e marque só o repositório do vault.
            <a className="hm-btn" href={NEW_TOKEN} target="_blank" rel="noopener noreferrer">
              Criar token no GitHub
            </a>
          </span>
        </li>
        <li>
          <span>
            Em <em>Permissions → Repository permissions</em>, deixe <strong>Contents</strong> em{' '}
            <em>Read and write</em>.
          </span>
        </li>
        <li>
          <span>Gere, copie e cole o token aqui embaixo.</span>
        </li>
      </ol>
      <form onSubmit={(e) => void submit(e)} className="hm-form">
        <label htmlFor="hm-token">Token do GitHub</label>
        <input
          id="hm-token"
          className="hm-input"
          type="password"
          value={token}
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          placeholder="github_pat_…"
          onChange={(e) => setToken(e.target.value)}
        />
        {error && (
          <p className="hm-error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="hm-btn primary" disabled={!token.trim() || busy}>
          {busy ? 'Conferindo…' : 'Conectar'}
        </button>
      </form>
    </main>
  )
}
