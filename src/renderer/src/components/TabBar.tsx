import { useState } from 'react'
import { titleFromPath } from '@shared/types'
import type { Theme } from '../editors/types'
import { IconClose, IconMoon, IconPlus, IconSettings, IconSidebar, IconSun } from './Icons'

interface Props {
  tabs: string[]
  active: string | null
  dirty: Set<string>
  platform: string
  theme: Theme
  onSelect: (path: string) => void
  onClose: (path: string) => void
  onMove: (from: number, to: number) => void
  onNew: () => void
  onToggleSidebar: () => void
  onToggleTheme: () => void
  onOpenSettings: () => void
}

const TAB_MIME = 'application/x-heft-tab'

export default function TabBar(p: Props): React.JSX.Element {
  const [dragIndex, setDragIndex] = useState<number | null>(null)
  const [dropAt, setDropAt] = useState<number | null>(null)

  const finishDrag = (): void => {
    setDragIndex(null)
    setDropAt(null)
  }

  return (
    <div className="tabbar" style={{ paddingLeft: p.platform === 'darwin' ? 80 : 8 }}>
      <button className="ibtn" onClick={p.onToggleSidebar} title="Mostrar/ocultar barra lateral" aria-label="Barra lateral">
        <IconSidebar />
      </button>
      <div className="tabs" role="tablist">
        {p.tabs.map((path, i) => {
          const isActive = path === p.active
          return (
            <div
              key={path}
              role="tab"
              aria-selected={isActive}
              className={
                'tab' +
                (isActive ? ' active' : '') +
                (dropAt === i && dragIndex !== null ? ' drop-before' : '') +
                (dropAt === i + 1 && i === p.tabs.length - 1 && dragIndex !== null ? ' drop-after' : '')
              }
              title={path}
              draggable
              onClick={() => p.onSelect(path)}
              onMouseDown={(e) => {
                if (e.button === 1) e.preventDefault() // evita o autoscroll do botão do meio
              }}
              onAuxClick={(e) => {
                if (e.button === 1) {
                  e.preventDefault()
                  p.onClose(path)
                }
              }}
              onDragStart={(e) => {
                e.dataTransfer.setData(TAB_MIME, path)
                e.dataTransfer.effectAllowed = 'move'
                setDragIndex(i)
              }}
              onDragOver={(e) => {
                if (dragIndex === null) return
                e.preventDefault()
                const r = e.currentTarget.getBoundingClientRect()
                setDropAt(e.clientX < r.left + r.width / 2 ? i : i + 1)
              }}
              onDrop={(e) => {
                e.preventDefault()
                if (dragIndex !== null && dropAt !== null) {
                  p.onMove(dragIndex, dropAt > dragIndex ? dropAt - 1 : dropAt)
                }
                finishDrag()
              }}
              onDragEnd={finishDrag}
            >
              <span className="tab-title">{titleFromPath(path)}</span>
              <button
                className={'tab-close' + (p.dirty.has(path) ? ' is-dirty' : '')}
                aria-label={`Fechar ${titleFromPath(path)}`}
                title={p.dirty.has(path) ? 'Alterações não salvas' : 'Fechar aba'}
                onClick={(e) => {
                  e.stopPropagation()
                  p.onClose(path)
                }}
              >
                <span className="dirty-dot" />
                <IconClose />
              </button>
            </div>
          )
        })}
        <button className="ibtn new-tab" onClick={p.onNew} title="Novo sketch (⌘T)" aria-label="Novo sketch">
          <IconPlus />
        </button>
      </div>
      <button
        className="ibtn"
        onClick={p.onToggleTheme}
        title={p.theme === 'dark' ? 'Tema claro' : 'Tema escuro'}
        aria-label="Alternar tema"
      >
        {p.theme === 'dark' ? <IconSun /> : <IconMoon />}
      </button>
      <button
        className="ibtn"
        onClick={p.onOpenSettings}
        title="Configurações (⌘,)"
        aria-label="Configurações"
      >
        <IconSettings />
      </button>
    </div>
  )
}
