import { useRef } from 'react'
import type { GitStatus, TreeNode, VaultInfo } from '@shared/types'
import FileTree, { type TreeActions } from './FileTree'
import SyncFooter from './SyncFooter'
import { IconFolderPlus, IconSketchPlus, IconSwap, IconSync } from './Icons'

interface Props {
  vault: VaultInfo
  width: number
  nodes: TreeNode[]
  expanded: Set<string>
  selected: string
  activePath: string | null
  dirty: Set<string>
  platform: string
  creatingFolder: string | null
  gitStatus: GitStatus | null
  syncing: boolean
  conflicts: number
  logOpen: boolean
  onResize: (width: number) => void
  onToggle: (path: string) => void
  onSelect: (path: string) => void
  onOpen: (path: string) => void
  onCreateFolder: (parent: string, name: string) => void
  onCancelCreateFolder: () => void
  onRename: (path: string, name: string) => void
  onMove: (from: string, toDir: string) => void
  actions: TreeActions
  onNewSketch: () => void
  onNewFolder: () => void
  onSync: () => void
  onSwitchVault: () => void
  onToggleLog: () => void
}

export const SIDEBAR_MIN = 190
export const SIDEBAR_MAX = 520

export default function Sidebar(p: Props): React.JSX.Element {
  const startRef = useRef<{ x: number; w: number } | null>(null)

  return (
    <aside className="sidebar" style={{ width: p.width }}>
      <header className="sb-head">
        <div className="vault-name" title={p.vault.root}>
          {p.vault.name}
        </div>
        <div className="sb-actions">
          <button className="ibtn" onClick={p.onNewSketch} title="Novo sketch (⌘N)" aria-label="Novo sketch">
            <IconSketchPlus />
          </button>
          <button className="ibtn" onClick={p.onNewFolder} title="Nova pasta (⇧⌘N)" aria-label="Nova pasta">
            <IconFolderPlus />
          </button>
          <button className="ibtn" onClick={p.onSync} title="Sincronizar (⇧⌘S)" aria-label="Sincronizar">
            <IconSync />
          </button>
          <button className="ibtn" onClick={p.onSwitchVault} title="Trocar de vault" aria-label="Trocar de vault">
            <IconSwap />
          </button>
        </div>
      </header>
      <FileTree
        nodes={p.nodes}
        expanded={p.expanded}
        selected={p.selected}
        activePath={p.activePath}
        dirty={p.dirty}
        platform={p.platform}
        creatingFolder={p.creatingFolder}
        onToggle={p.onToggle}
        onSelect={p.onSelect}
        onOpen={p.onOpen}
        onCreateFolder={p.onCreateFolder}
        onCancelCreateFolder={p.onCancelCreateFolder}
        onRename={p.onRename}
        onMove={p.onMove}
        actions={p.actions}
      />
      <SyncFooter
        status={p.gitStatus}
        syncing={p.syncing}
        conflicts={p.conflicts}
        logOpen={p.logOpen}
        onSync={p.onSync}
        onToggleLog={p.onToggleLog}
      />
      <div
        className="resizer"
        role="separator"
        aria-orientation="vertical"
        onPointerDown={(e) => {
          startRef.current = { x: e.clientX, w: p.width }
          e.currentTarget.setPointerCapture(e.pointerId)
        }}
        onPointerMove={(e) => {
          const s = startRef.current
          if (!s) return
          p.onResize(Math.max(SIDEBAR_MIN, Math.min(SIDEBAR_MAX, s.w + e.clientX - s.x)))
        }}
        onPointerUp={() => {
          startRef.current = null
        }}
        onPointerCancel={() => {
          startRef.current = null
        }}
      />
    </aside>
  )
}
