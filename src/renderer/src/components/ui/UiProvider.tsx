import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode
} from 'react'
import Modal from './Modal'

export type ToastKind = 'info' | 'success' | 'error'

interface ToastOptions {
  action?: { label: string; onClick: () => void }
  ms?: number
}

interface ToastItem {
  id: number
  message: string
  kind: ToastKind
  action?: ToastOptions['action']
}

export interface ConfirmOptions {
  title: string
  message?: ReactNode
  confirmLabel?: string
  cancelLabel?: string
  danger?: boolean
}

export interface Ui {
  toast: (message: string, kind?: ToastKind, opts?: ToastOptions) => void
  confirm: (opts: ConfirmOptions) => Promise<boolean>
}

const UiContext = createContext<Ui | null>(null)

export function useUi(): Ui {
  const ui = useContext(UiContext)
  if (!ui) throw new Error('useUi fora do UiProvider')
  return ui
}

export function UiProvider({ children }: { children: ReactNode }): React.JSX.Element {
  const [toasts, setToasts] = useState<ToastItem[]>([])
  const [pending, setPending] = useState<{ opts: ConfirmOptions; resolve: (v: boolean) => void } | null>(null)
  const seq = useRef(0)

  const dismiss = useCallback((id: number) => setToasts((t) => t.filter((x) => x.id !== id)), [])

  const toast = useCallback<Ui['toast']>(
    (message, kind = 'info', opts) => {
      const id = ++seq.current
      setToasts((t) => [...t.slice(-4), { id, message, kind, action: opts?.action }])
      window.setTimeout(() => dismiss(id), opts?.ms ?? (kind === 'error' ? 7000 : 4000))
    },
    [dismiss]
  )

  const confirm = useCallback<Ui['confirm']>(
    (opts) => new Promise<boolean>((resolve) => setPending({ opts, resolve })),
    []
  )

  const answer = (v: boolean): void => {
    pending?.resolve(v)
    setPending(null)
  }

  const ui = useMemo<Ui>(() => ({ toast, confirm }), [toast, confirm])

  return (
    <UiContext.Provider value={ui}>
      {children}
      {pending && (
        <ConfirmDialog opts={pending.opts} onAnswer={answer} />
      )}
      <div className="toasts" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.kind}`} role="status">
            <span className="toast-msg" onClick={() => dismiss(t.id)}>
              {t.message}
            </span>
            {t.action && (
              <button
                className="btn small"
                onClick={() => {
                  t.action?.onClick()
                  dismiss(t.id)
                }}
              >
                {t.action.label}
              </button>
            )}
          </div>
        ))}
      </div>
    </UiContext.Provider>
  )
}

function ConfirmDialog({
  opts,
  onAnswer
}: {
  opts: ConfirmOptions
  onAnswer: (v: boolean) => void
}): React.JSX.Element {
  const cancelRef = useRef<HTMLButtonElement>(null)
  useEffect(() => cancelRef.current?.focus(), [])
  return (
    <Modal
      title={opts.title}
      width={400}
      onClose={() => onAnswer(false)}
      footer={
        <>
          <button ref={cancelRef} className="btn" onClick={() => onAnswer(false)}>
            {opts.cancelLabel ?? 'Cancelar'}
          </button>
          <button className={'btn ' + (opts.danger ? 'danger' : 'primary')} onClick={() => onAnswer(true)}>
            {opts.confirmLabel ?? 'Confirmar'}
          </button>
        </>
      }
    >
      {opts.message && <p className="modal-text">{opts.message}</p>}
    </Modal>
  )
}
