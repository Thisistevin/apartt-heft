import { useState } from 'react'
import { FONTS, type FontKey } from '@shared/palette'
import { fileExt, titleFromPath } from '@shared/types'
import { dirname, joinPath, sanitizeName } from '@renderer/lib/paths'
import Sheet from '../ui/Sheet'
import { useApp } from '../lib/context'
import { folderList } from '../lib/files'

type Step = 'menu' | 'rename' | 'move' | 'font' | 'delete'

interface Props {
  path: string
  font: FontKey | undefined
  inConflict: boolean
  onFont: (font: FontKey | null) => void
  onRename: (to: string) => Promise<void>
  onDelete: () => Promise<void>
  onClose: () => void
}

const TITLES: Record<Step, string> = {
  menu: 'Arquivo',
  rename: 'Renomear',
  move: 'Mover para pasta',
  font: 'Fonte deste arquivo',
  delete: 'Excluir arquivo?'
}

export default function FileMenu({ path, font, inConflict, onFont, onRename, onDelete, onClose }: Props): React.JSX.Element {
  const { tree } = useApp()
  const [step, setStep] = useState<Step>('menu')
  const [name, setName] = useState(() => titleFromPath(path))
  const [busy, setBusy] = useState(false)
  const file = path.slice(path.lastIndexOf('/') + 1)

  const run = async (job: () => Promise<void>): Promise<void> => {
    setBusy(true)
    await job()
    setBusy(false)
  }

  const row = (label: string, next: Step, extra = ''): React.JSX.Element => (
    <button
      type="button"
      className={`hm-row ${extra}`}
      disabled={inConflict && next !== 'font'}
      onClick={() => setStep(next)}
    >
      {label}
    </button>
  )

  return (
    <Sheet title={TITLES[step]} onClose={onClose}>
      {step === 'menu' && (
        <>
          {row('Renomear', 'rename')}
          {row('Mover para pasta', 'move')}
          {row('Fonte', 'font')}
          {row('Excluir', 'delete', 'danger')}
          {inConflict && <p className="hm-muted">Resolva o conflito antes de renomear, mover ou excluir.</p>}
        </>
      )}
      {step === 'rename' && (
        <form
          className="hm-form"
          onSubmit={(e) => {
            e.preventDefault()
            const clean = sanitizeName(name)
            if (clean) void run(() => onRename(joinPath(dirname(path), clean + fileExt(path))))
          }}
        >
          <input className="hm-input" autoFocus aria-label="Novo nome" value={name} onChange={(e) => setName(e.target.value)} />
          <button type="submit" className="hm-btn primary" disabled={!sanitizeName(name) || busy}>
            Renomear
          </button>
        </form>
      )}
      {step === 'move' &&
        ['', ...folderList(tree)].map((dir) => (
          <button
            key={dir}
            type="button"
            className="hm-row"
            disabled={busy || dir === dirname(path)}
            onClick={() => void run(() => onRename(joinPath(dir, file)))}
          >
            {dir || 'Raiz do vault'}
          </button>
        ))}
      {step === 'font' &&
        [...FONTS, null].map((f) => (
          <button
            key={f?.key ?? 'default'}
            type="button"
            className="hm-row"
            style={f ? { fontFamily: f.css } : undefined}
            aria-pressed={font === f?.key}
            onClick={() => {
              onFont(f?.key ?? null)
              onClose()
            }}
          >
            {f?.name ?? 'Padrão do app'}
          </button>
        ))}
      {step === 'delete' && (
        <>
          <p>
            “{titleFromPath(path)}” será excluído deste iPhone e do GitHub no próximo envio. O histórico do repositório
            guarda as versões enviadas.
          </p>
          <div className="hm-stack">
            <button type="button" className="hm-btn danger" disabled={busy} onClick={() => void run(onDelete)}>
              Excluir
            </button>
            <button type="button" className="hm-btn" onClick={onClose}>
              Cancelar
            </button>
          </div>
        </>
      )}
    </Sheet>
  )
}
