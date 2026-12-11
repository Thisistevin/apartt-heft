import { FONTS, fontOption } from '@shared/palette'
import type { FontKey } from '@shared/palette'

/** Escolha de fonte: À mão / Comum / Terminal / Padrão (herda). */
export function FontChoices({
  value,
  docFont,
  onChange,
  defaultLabel
}: {
  value: FontKey | undefined
  docFont: FontKey
  onChange: (font: FontKey | undefined) => void
  defaultLabel: string
}): React.JSX.Element {
  return (
    <div className="hb-fonts" role="group" aria-label="Fonte">
      {FONTS.map((f) => (
        <button
          key={f.key}
          type="button"
          className={`hb-font-opt${value === f.key ? ' is-on' : ''}`}
          style={{ fontFamily: f.css }}
          aria-pressed={value === f.key}
          onClick={() => onChange(f.key)}
        >
          {f.name}
        </button>
      ))}
      <button
        type="button"
        className={`hb-font-opt${!value ? ' is-on' : ''}`}
        aria-pressed={!value}
        title={`${fontOption(docFont).name}`}
        onClick={() => onChange(undefined)}
      >
        {defaultLabel}
      </button>
    </div>
  )
}
