import { useState } from 'react'
import { ACCENTS, FONTS } from '@shared/palette'
import type { Appearance, ThemeMode } from '../lib/appearance'
import { currentDevice, setDeviceName } from '../lib/device'
import { IconCheck } from './Icons'
import Segmented from './Segmented'
import Modal from './ui/Modal'

interface Props {
  appearance: Appearance
  /** vault aberto; ausente na tela inicial */
  vaultName?: string
  autoSync: boolean
  onAutoSync: (on: boolean) => void
  onClose: () => void
}

const MODES: { value: ThemeMode; label: string }[] = [
  { value: 'light', label: 'Claro' },
  { value: 'dark', label: 'Escuro' },
  { value: 'system', label: 'Sistema' }
]

/** Configurações do app. Tudo aplica na hora (prévia instantânea) e é salvo no localStorage. */
export default function SettingsModal({ appearance: a, vaultName, autoSync, onAutoSync, onClose }: Props): React.JSX.Element {
  const [device, setDevice] = useState(() => currentDevice().name)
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

      <section className="set-section">
        <h3>Sincronização</h3>
        <label className="field">
          <span>Nome deste aparelho</span>
          <input
            value={device}
            maxLength={40}
            spellCheck={false}
            onChange={(e) => {
              setDevice(e.target.value)
              setDeviceName(e.target.value)
            }}
            onBlur={() => setDevice(currentDevice().name)}
          />
        </label>
        <p className="set-hint">Aparece no histórico do GitHub, para quem tiver acesso ao repositório.</p>
        {vaultName && (
          <>
            <label className="check set-check">
              <input type="checkbox" checked={autoSync} onChange={(e) => onAutoSync(e.target.checked)} />
              <span>Enviar alterações automaticamente</span>
            </label>
            <p className="set-hint">
              Só no vault "{vaultName}": cria um commit e envia ao GitHub 30 segundos depois da última alteração e ao sair da
              janela.
            </p>
          </>
        )}
      </section>
    </Modal>
  )
}
