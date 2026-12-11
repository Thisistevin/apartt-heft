import type { ColorKey } from '@shared/palette'
import { PALETTE } from '@shared/palette'

interface Props {
  value: ColorKey | undefined
  onChange: (color: ColorKey | undefined) => void
  label: string
}

/** Bolinhas da paleta + "sem cor" (neutro do tema). */
export function ColorPicker({ value, onChange, label }: Props): React.JSX.Element {
  return (
    <div className="hb-colors" role="group" aria-label={label}>
      <button
        type="button"
        className={`hb-color hb-color-none${!value ? ' is-on' : ''}`}
        aria-pressed={!value}
        title="Sem cor"
        aria-label="Sem cor"
        onClick={() => onChange(undefined)}
      />
      {PALETTE.map((c) => (
        <button
          key={c.key}
          type="button"
          className={`hb-color${value === c.key ? ' is-on' : ''}`}
          style={{ background: c.base }}
          aria-pressed={value === c.key}
          title={c.name}
          aria-label={c.name}
          onClick={() => onChange(c.key)}
        />
      ))}
    </div>
  )
}
