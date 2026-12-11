import { ACCENTS, FONTS } from '@shared/palette'
import type { Appearance, ThemeMode } from '../lib/appearance'
import { IconCheck } from './Icons'
import Segmented from './Segmented'
import Modal from './ui/Modal'

interface Props {
  appearance: Appearance
  onClose: () => void
}

const MODES: { value: ThemeMode; label: string }[] = [
  { value: 'light', label: 'Claro' },
  { value: 'dark', label: 'Escuro' },
  { value: 'system', label: 'Sistema' }
]

/** Configurações do app. Tudo aplica na hora (prévia instantânea) e é salvo no localStorage. */
export default function SettingsModal({ appearance: a, onClose }: Props): React.JSX.Element {
  return (
    <Modal
      title="Configurações"
      width={460}
      onClose={onClose}
      footer={
        <button className="btn primary" onClick={onClose}>
          Pronto
        </button>
      }
    >
      <section className="set-section">
        <h3>Tema</h3>
        <Segmented<ThemeMode> label="Tema" value={a.mode} options={MODES} onChange={a.setMode} />
      </section>

      <section className="set-section">
        <h3>Cor de destaque</h3>
        <div className="swatches" role="radiogroup" aria-label="Cor de destaque">
          {ACCENTS.map((t) => {
            const on = t.key === a.accent
            const color = a.theme === 'dark' ? t.dark : t.light
            return (
              <button
                key={t.key}
                role="radio"
                aria-checked={on}
                aria-label={t.name}
                title={t.name}
                className={'swatch' + (on ? ' on' : '')}
                style={{ ['--sw' as string]: color }}
                onClick={() => a.setAccent(t.key)}
              >
                {on && <IconCheck />}
              </button>
            )
          })}
        </div>
        <p className="set-hint">{ACCENTS.find((t) => t.key === a.accent)?.name}</p>
      </section>

      <section className="set-section">
        <h3>Fonte padrão</h3>
        <div className="font-opts" role="radiogroup" aria-label="Fonte padrão">
          {FONTS.map((f) => (
            <button
              key={f.key}
              role="radio"
              aria-checked={f.key === a.font}
              className={'font-opt' + (f.key === a.font ? ' on' : '')}
              onClick={() => a.setFont(f.key)}
            >
              <span className="font-sample" style={{ fontFamily: f.css }}>
                Aa
              </span>
              <span className="font-name">{f.name}</span>
            </button>
          ))}
        </div>
        <p className="set-hint">Vale para a interface e para arquivos sem fonte própria.</p>
      </section>
    </Modal>
  )
}
