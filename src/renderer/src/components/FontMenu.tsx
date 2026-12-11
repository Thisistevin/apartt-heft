import { useEffect, useRef, useState } from 'react'
import { FONTS, fontOption, type FontKey } from '@shared/palette'
import { IconCheck } from './Icons'

interface Props {
  /** fonte própria do arquivo; undefined = usa o padrão do app */
  value: FontKey | undefined
  appFont: FontKey
  onChange: (font: FontKey | undefined) => void
}

/** Seletor compacto "Aa" da fonte do arquivo. */
export default function FontMenu({ value, appFont, onChange }: Props): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent): void => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('mousedown', onDown, true)
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.removeEventListener('mousedown', onDown, true)
      window.removeEventListener('keydown', onKey, true)
    }
  }, [open])

  const pick = (f: FontKey | undefined): void => {
    setOpen(false)
    if (f !== value) onChange(f)
  }

  return (
    <div className="fontmenu" ref={ref}>
      <button
        className={'ibtn fontmenu-btn' + (value ? ' set' : '')}
        onClick={() => setOpen((v) => !v)}
        title={`Fonte deste arquivo: ${value ? fontOption(value).name : `Padrão do app (${fontOption(appFont).name})`}`}
        aria-label="Fonte do arquivo"
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <span style={{ fontFamily: fontOption(value ?? appFont).css }}>Aa</span>
      </button>
      {open && (
        <div className="fontmenu-pop" role="menu">
          {FONTS.map((f) => (
            <button key={f.key} role="menuitemradio" aria-checked={value === f.key} onClick={() => pick(f.key)}>
              <span className="fm-check">{value === f.key && <IconCheck />}</span>
              <span style={{ fontFamily: f.css }}>{f.name}</span>
            </button>
          ))}
          <div className="ctx-sep" role="separator" />
          <button role="menuitemradio" aria-checked={value === undefined} onClick={() => pick(undefined)}>
            <span className="fm-check">{value === undefined && <IconCheck />}</span>
            <span>
              Padrão do app <span className="muted">({fontOption(appFont).name})</span>
            </span>
          </button>
        </div>
      )}
    </div>
  )
}
