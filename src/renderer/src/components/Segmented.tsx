import type { CSSProperties } from 'react'

interface Option<T extends string> {
  value: T
  label: string
  /** estilo extra do botão (ex.: prévia da fonte) */
  style?: CSSProperties
}

interface Props<T extends string> {
  value: T
  options: Option<T>[]
  onChange: (v: T) => void
  label: string
}

export default function Segmented<T extends string>({
  value,
  options,
  onChange,
  label
}: Props<T>): React.JSX.Element {
  return (
    <div className="seg" role="radiogroup" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          role="radio"
          aria-checked={o.value === value}
          className={o.value === value ? 'on' : ''}
          style={o.style}
          onClick={() => o.value !== value && onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}
