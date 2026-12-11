import type { RecentVault } from '../lib/useVault'
import Logo from './Logo'
import { IconClose, IconGithub, IconSettings } from './Icons'

interface Props {
  recents: RecentVault[]
  platform: string
  onOpenFolder: () => void
  onCreate: () => void
  onGithub: () => void
  onOpenRecent: (root: string) => void
  onRemoveRecent: (root: string) => void
  onSettings: () => void
}

export default function HomeScreen({
  recents,
  onOpenFolder,
  onCreate,
  onGithub,
  onOpenRecent,
  onRemoveRecent,
  onSettings,
  platform
}: Props): React.JSX.Element {
  return (
    <div className="home">
      <div className="home-drag" style={{ paddingRight: platform === 'darwin' ? 12 : 150 }}>
        <button className="ibtn" onClick={onSettings} title="Configurações (⌘,)" aria-label="Configurações">
          <IconSettings />
        </button>
      </div>
      <main className="home-card">
        <Logo size={92} />
        <h1>Apartt Heft</h1>
        <p className="tagline">Sketches à mão livre, boards e notas numa pasta sua.</p>
        <div className="home-actions">
          <button className="btn primary" onClick={onOpenFolder}>
            Abrir pasta
          </button>
          <button className="btn" onClick={onCreate}>
            Criar vault
          </button>
          <button className="btn" onClick={onGithub}>
            <IconGithub /> Conectar GitHub
          </button>
        </div>
        {recents.length > 0 && (
          <section className="recents">
            <h2>Recentes</h2>
            <ul>
              {recents.map((r) => (
                <li key={r.root}>
                  <button className="recent" onClick={() => onOpenRecent(r.root)} title={r.root}>
                    <span className="recent-name">{r.name}</span>
                    <span className="recent-path">{r.root}</span>
                  </button>
                  <button
                    className="ibtn"
                    onClick={() => onRemoveRecent(r.root)}
                    title="Remover da lista"
                    aria-label={`Remover ${r.name} da lista`}
                  >
                    <IconClose />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </div>
  )
}
