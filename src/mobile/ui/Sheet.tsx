import { useEffect, useRef, type ReactNode } from 'react'
import { IconClose } from '@renderer/components/Icons'

interface Props {
  title: string
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
}

/** Painel inferior, ao alcance do polegar. */
export default function Sheet({ title, onClose, children, footer }: Props): React.JSX.Element {
  const ref = useRef<HTMLDivElement>(null)
  // o toque que abriu o painel não pode fechá-lo: só vale se começar no fundo
  const onBackdrop = useRef(false)

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null
    if (!ref.current?.contains(document.activeElement)) ref.current?.focus()
    return () => before?.focus?.({ preventScroll: true })
  }, [])

  return (
    <div
      className="hm-overlay"
      onPointerDown={(e) => {
        onBackdrop.current = e.target === e.currentTarget
      }}
      onClick={(e) => {
        if (onBackdrop.current && e.target === e.currentTarget) onClose()
        onBackdrop.current = false
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape') onClose()
      }}
    >
      <div className="hm-sheet" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={ref}>
        <header className="hm-sheet-head">
          <h2>{title}</h2>
          <button type="button" className="hm-icon" onClick={onClose} aria-label="Fechar">
            <IconClose />
          </button>
        </header>
        <div className="hm-sheet-body">{children}</div>
        {footer && <footer className="hm-sheet-foot">{footer}</footer>}
      </div>
    </div>
  )
}
