import { useEffect, useRef, useState } from 'react'
import { isMarkdownFile, titleFromPath, type TreeNode } from '@shared/types'
import { dirname } from '../lib/paths'
import ContextMenu, { type MenuItem } from './ui/ContextMenu'
import { IconChevron, IconFile, IconFolder } from './Icons'

export interface TreeActions {
  newSketch: (dir: string) => void
  newFolder: (dir: string) => void
  reveal: (path: string) => void
  trash: (path: string) => void
}

interface Props {
  nodes: TreeNode[]
  expanded: Set<string>
  selected: string
  activePath: string | null
  dirty: Set<string>
  platform: string
  /** pasta onde mostrar o campo de nova pasta ('' = raiz) */
  creatingFolder: string | null
  onToggle: (path: string) => void
  onSelect: (path: string) => void
  onOpen: (path: string) => void
  onCreateFolder: (parent: string, name: string) => void
  onCancelCreateFolder: () => void
  onRename: (path: string, name: string) => void
  onMove: (from: string, toDir: string) => void
  actions: TreeActions
}

function InlineInput({
  initial,
  placeholder,
  onCommit,
  onCancel
}: {
  initial: string
  placeholder?: string
  onCommit: (value: string) => void
  onCancel: () => void
}): React.JSX.Element {
  const [value, setValue] = useState(initial)
  const done = useRef(false)
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => {
    ref.current?.focus()
    ref.current?.select()
  }, [])
  const finish = (commit: boolean): void => {
    if (done.current) return
    done.current = true
    if (commit && value.trim()) onCommit(value)
    else onCancel()
  }
  return (
    <input
      ref={ref}
      className="inline-input"
      value={value}
      placeholder={placeholder}
      spellCheck={false}
      onChange={(e) => setValue(e.target.value)}
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.key === 'Enter') finish(true)
        else if (e.key === 'Escape') finish(false)
        e.stopPropagation()
      }}
      onBlur={() => finish(true)}
    />
  )
}

const NODE_MIME = 'application/x-heft-node'

export default function FileTree(p: Props): React.JSX.Element {
  const [renaming, setRenaming] = useState<string | null>(null)
  const [menu, setMenu] = useState<{ x: number; y: number; node: TreeNode | null } | null>(null)
  const [dropTarget, setDropTarget] = useState<string | null>(null)
  const dragging = useRef<string | null>(null)

  const canDrop = (toDir: string): boolean => {
    const from = dragging.current
    if (!from) return false
    if (dirname(from) === toDir) return false
    if (toDir === from || toDir.startsWith(from + '/')) return false
    return true
  }

  const dropHandlers = (targetDir: string) => ({
    onDragOver: (e: React.DragEvent) => {
      if (!dragging.current) return
      e.stopPropagation()
      if (canDrop(targetDir)) {
        e.preventDefault()
        e.dataTransfer.dropEffect = 'move'
        setDropTarget(targetDir)
      } else setDropTarget(null)
    },
    onDrop: (e: React.DragEvent) => {
      if (!dragging.current) return
      e.preventDefault()
      e.stopPropagation()
      const from = dragging.current
      dragging.current = null
      setDropTarget(null)
      if (from && dirname(from) !== targetDir) p.onMove(from, targetDir)
    }
  })

  const menuItems = (node: TreeNode | null): MenuItem[] => {
    const dir = node ? (node.kind === 'dir' ? node.path : dirname(node.path)) : ''
    const items: MenuItem[] = [
      { label: 'Novo sketch aqui', onClick: () => p.actions.newSketch(dir) },
      { label: 'Nova pasta aqui', onClick: () => p.actions.newFolder(dir) }
    ]
    if (node) {
      items.push(
        { label: '', separator: true, onClick: () => undefined },
        { label: 'Renomear', onClick: () => setRenaming(node.path) },
        {
          label: p.platform === 'darwin' ? 'Mostrar no Finder' : 'Mostrar na pasta',
          onClick: () => p.actions.reveal(node.path)
        },
        { label: '', separator: true, onClick: () => undefined },
        { label: 'Excluir', danger: true, onClick: () => p.actions.trash(node.path) }
      )
    }
    return items
  }

  const renderCreateRow = (parent: string, depth: number): React.ReactNode =>
    p.creatingFolder === parent ? (
      <div className="tree-row creating" style={{ paddingLeft: 8 + depth * 14 }}>
        <span className="tree-chev" />
        <IconFolder />
        <InlineInput
          initial=""
          placeholder="Nome da pasta"
          onCommit={(v) => p.onCreateFolder(parent, v)}
          onCancel={p.onCancelCreateFolder}
        />
      </div>
    ) : null

  const renderNodes = (nodes: TreeNode[], depth: number): React.ReactNode =>
    nodes.map((node) => {
      const isDir = node.kind === 'dir'
      const open = isDir && p.expanded.has(node.path)
      const isRenaming = renaming === node.path
      const classes =
        'tree-row' +
        (p.selected === node.path ? ' selected' : '') +
        (!isDir && p.activePath === node.path ? ' active' : '') +
        (isDir && dropTarget === node.path ? ' drop' : '')
      return (
        <div key={node.path}>
          <div
            className={classes}
            style={{ paddingLeft: 8 + depth * 14 }}
            role="treeitem"
            aria-expanded={isDir ? open : undefined}
            draggable={!isRenaming}
            title={node.path}
            onClick={(e) => {
              e.stopPropagation()
              p.onSelect(node.path)
              if (isDir) p.onToggle(node.path)
              else p.onOpen(node.path)
            }}
            onContextMenu={(e) => {
              e.preventDefault()
              e.stopPropagation()
              p.onSelect(node.path)
              setMenu({ x: e.clientX, y: e.clientY, node })
            }}
            onDragStart={(e) => {
              dragging.current = node.path
              e.dataTransfer.setData(NODE_MIME, node.path)
              e.dataTransfer.effectAllowed = 'move'
            }}
            onDragEnd={() => {
              dragging.current = null
              setDropTarget(null)
            }}
            {...dropHandlers(isDir ? node.path : dirname(node.path))}
          >
            <span className={'tree-chev' + (open ? ' open' : '')}>{isDir && <IconChevron />}</span>
            {isDir ? <IconFolder /> : <IconFile />}
            {isRenaming ? (
              <InlineInput
                initial={isDir ? node.name : titleFromPath(node.path)}
                onCommit={(v) => {
                  setRenaming(null)
                  p.onRename(node.path, v)
                }}
                onCancel={() => setRenaming(null)}
              />
            ) : (
              <span className="tree-name">{isDir ? node.name : titleFromPath(node.path)}</span>
            )}
            {!isDir && !isRenaming && isMarkdownFile(node.path) && <span className="tree-ext">md</span>}
            {!isDir && p.dirty.has(node.path) && <span className="dirty-dot on" title="Alterações não salvas" />}
          </div>
          {open && (
            <>
              {renderCreateRow(node.path, depth + 1)}
              {renderNodes(node.children ?? [], depth + 1)}
            </>
          )}
        </div>
      )
    })

  return (
    <div
      className={'tree' + (dropTarget === '' ? ' drop-root' : '')}
      role="tree"
      onClick={() => p.onSelect('')}
      onContextMenu={(e) => {
        e.preventDefault()
        setMenu({ x: e.clientX, y: e.clientY, node: null })
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropTarget(null)
      }}
      {...dropHandlers('')}
    >
      {renderCreateRow('', 0)}
      {renderNodes(p.nodes, 0)}
      {p.nodes.length === 0 && p.creatingFolder === null && (
        <p className="tree-empty">Nenhum sketch ainda. Use o botão de novo sketch acima.</p>
      )}
      {menu && <ContextMenu x={menu.x} y={menu.y} items={menuItems(menu.node)} onClose={() => setMenu(null)} />}
    </div>
  )
}
