import { useEffect, useRef, type ReactNode } from 'react'
import { IconClose } from '../Icons'

interface Props {
  title: string
  onClose: () => void
  children: ReactNode
  footer?: ReactNode
  width?: number
  /** fecha com Esc, clique fora e botão x (padrão: true) */
  dismissable?: boolean
}

export default function Modal({
  title,
  onClose,
  children,
  footer,
  width = 480,
  dismissable = true
}: Props): React.JSX.Element {
  const closeRef = useRef(onClose)
  closeRef.current = onClose

  useEffect(() => {
    if (!dismissable) return
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        closeRef.current()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [dismissable])

  return (
    <div
      className="modal-overlay"
      onMouseDown={(e) => {
        if (dismissable && e.target === e.currentTarget) onClose()
      }}
    >
      <div className="modal" role="dialog" aria-modal="true" aria-label={title} style={{ width }}>
        <header className="modal-head">
          <h2>{title}</h2>
          {dismissable && (
            <button className="ibtn" onClick={onClose} title="Fechar" aria-label="Fechar">
              <IconClose />
            </button>
          )}
        </header>
        <div className="modal-body">{children}</div>
        {footer && <footer className="modal-foot">{footer}</footer>}
      </div>
    </div>
  )
}
