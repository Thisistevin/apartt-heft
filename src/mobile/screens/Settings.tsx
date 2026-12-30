import { useState } from 'react'
import { ACCENTS, FONTS } from '@shared/palette'
import { errMessage } from '@renderer/lib/errors'
import Sheet from '../ui/Sheet'
import Segmented from '../ui/Segmented'
import { IconBack } from '../ui/Icons'
import { useApp } from '../lib/context'

export default function Settings(): React.JSX.Element {
  const { engine, vault, state, appearance, back, go, signOut, toast } = useApp()
  const [name, setName] = useState(() => engine.device().name)
  const [leaving, setLeaving] = useState(false)

  const saveName = async (): Promise<void> => {
    if (!name.trim() || name.trim() === engine.device().name) return setName(engine.device().name)
    try {
      await engine.setDeviceName(name)
      setName(engine.device().name)
    } catch (e) {
      toast(errMessage(e))
    }
  }

  return (
    <>
      <header className="hm-top">
        <button type="button" className="hm-icon" onClick={back} aria-label="Voltar">
          <IconBack />
        </button>
        <h1>Ajustes</h1>
      </header>
      <main className="hm-scroll hm-settings">
        <section>
          <h2>Tema</h2>
          <Segmented
            label="Tema"
            value={appearance.mode}
            options={[
              { value: 'system', label: 'Sistema' },
              { value: 'light', label: 'Claro' },
              { value: 'dark', label: 'Escuro' }
            ]}
            onChange={appearance.setMode}
          />
        </section>
        <section>
          <h2>Destaque</h2>
          <div className="hm-swatches" role="group" aria-label="Cor de destaque">
            {ACCENTS.map((a) => (
              <button
                key={a.key}
                type="button"
                className="hm-swatch"
                aria-label={a.name}
                aria-pressed={appearance.accent === a.key}
                onClick={() => appearance.setAccent(a.key)}
              >
                <span style={{ background: a[appearance.theme] }} />
              </button>
            ))}
          </div>
        </section>
        <section>
          <h2>Fonte</h2>
          <Segmented
            label="Fonte"
            value={appearance.font}
            options={FONTS.map((f) => ({ value: f.key, label: f.name }))}
            onChange={appearance.setFont}
          />
        </section>
        <section>
          <h2>
            <label htmlFor="hm-device">Nome deste aparelho</label>
          </h2>
          <input
            id="hm-device"
            className="hm-input"
            value={name}
            maxLength={40}
            enterKeyHint="done"
            onChange={(e) => setName(e.target.value)}
            onBlur={() => void saveName()}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur()
            }}
          />
          <p className="hm-muted">Aparece no GitHub junto de cada envio.</p>
        </section>
        <section>
          <h2>Vault</h2>
          <p>{vault?.nwo}</p>
          <button type="button" className="hm-btn" disabled={state.pending > 0} onClick={() => go({ name: 'repos' })}>
            Trocar de vault
          </button>
          {state.pending > 0 && <p className="hm-muted">Envie as alterações antes de trocar de vault.</p>}
        </section>
        <section>
          <button type="button" className="hm-btn danger" onClick={() => setLeaving(true)}>
            Sair
          </button>
        </section>
      </main>
      {leaving && (
        <Sheet title="Sair do GitHub?" onClose={() => setLeaving(false)}>
          {state.pending > 0 && (
            <p className="hm-error" role="alert">
              {state.pending === 1
                ? '1 alteração ainda não foi enviada e será perdida.'
                : `${state.pending} alterações ainda não foram enviadas e serão perdidas.`}
            </p>
          )}
          <p>O token e a cópia do vault neste iPhone serão apagados. O que já está no GitHub continua lá.</p>
          <div className="hm-stack">
            <button type="button" className="hm-btn danger" onClick={() => void signOut().catch((e) => toast(errMessage(e)))}>
              {state.pending > 0 ? 'Sair e perder o que não foi enviado' : 'Sair'}
            </button>
            <button type="button" className="hm-btn" onClick={() => setLeaving(false)}>
              Cancelar
            </button>
          </div>
        </Sheet>
      )}
    </>
  )
}
