import { useState } from 'react'
import { IconChevron, IconFile, IconFolder, IconPlus, IconSettings } from '@renderer/components/Icons'
import { dirname, sketchList } from '@renderer/lib/paths'
import { titleFromPath, type TreeNode } from '@shared/types'
import { useApp } from '../lib/context'
import { getRecents } from '../lib/prefs'
import SyncPill from '../ui/SyncPill'
import NewFileSheet from './NewFileSheet'

/** pastas abertas sobrevivem à troca de tela */
const expanded = new Set<string>()

const normalize = (s: string): string => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

function FileRow({ path, detail }: { path: string; detail?: string }): React.JSX.Element {
  const { go } = useApp()
  return (
    <button type="button" className="hm-row" onClick={() => go({ name: 'file', path })}>
      <IconFile />
      <span className="hm-row-text">
        <strong>{titleFromPath(path)}</strong>
        {detail && <small>{detail}</small>}
      </span>
    </button>
  )
}

function Folder({ node }: { node: TreeNode }): React.JSX.Element {
  const [open, setOpen] = useState(() => expanded.has(node.path))
  return (
    <li>
      <button
        type="button"
        className="hm-row"
        aria-expanded={open}
        onClick={() => {
          if (open) expanded.delete(node.path)
          else expanded.add(node.path)
          setOpen(!open)
        }}
      >
        <IconFolder />
        <span className="hm-row-text">
          <strong>{node.name}</strong>
        </span>
        <span className={`hm-chevron${open ? ' open' : ''}`}>
          <IconChevron />
        </span>
      </button>
      {open && <Tree nodes={node.children ?? []} />}
    </li>
  )
}

function Tree({ nodes }: { nodes: TreeNode[] }): React.JSX.Element {
  return (
    <ul className="hm-list">
      {nodes.map((n) =>
        n.kind === 'dir' ? (
          <Folder key={n.path} node={n} />
        ) : (
          <li key={n.path}>
            <FileRow path={n.path} />
          </li>
        )
      )}
    </ul>
  )
}

export default function Home(): React.JSX.Element {
  const { vault, tree, state, go } = useApp()
  const [query, setQuery] = useState('')
  const [creating, setCreating] = useState(false)

  const files = sketchList(tree)
  const q = normalize(query.trim())
  const found = q ? files.filter((p) => normalize(titleFromPath(p)).includes(q)) : []
  const recents = vault ? getRecents(vault.nwo).filter((p) => files.includes(p)) : []

  return (
    <>
      <header className="hm-home-head">
        <div>
          <h1>{vault?.name}</h1>
          <small>{vault?.nwo}</small>
        </div>
        <button type="button" className="hm-icon" onClick={() => go({ name: 'settings' })} aria-label="Ajustes">
          <IconSettings />
        </button>
      </header>
      <div className="hm-search">
        <input
          className="hm-input"
          type="search"
          value={query}
          placeholder="Buscar por nome"
          aria-label="Buscar por nome"
          enterKeyHint="search"
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      <main className="hm-scroll">
        {state.phase === 'auth' && (
          <div className="hm-banner" role="alert">
            <p>{state.message ?? 'O GitHub recusou o token. O que você editar fica guardado neste iPhone.'}</p>
            <button type="button" className="hm-btn" onClick={() => go({ name: 'connect' })}>
              Trocar token
            </button>
          </div>
        )}
        {q ? (
          <ul className="hm-list" aria-label="Resultados">
            {found.map((p) => (
              <li key={p}>
                <FileRow path={p} detail={dirname(p)} />
              </li>
            ))}
            {!found.length && <li className="hm-muted">Nenhum arquivo com esse nome.</li>}
          </ul>
        ) : (
          <>
            {recents.length > 0 && (
              <section>
                <h2>Recentes</h2>
                <ul className="hm-list">
                  {recents.map((p) => (
                    <li key={p}>
                      <FileRow path={p} detail={dirname(p)} />
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <section>
              <h2>Pastas e arquivos</h2>
              {tree.length ? <Tree nodes={tree} /> : <p className="hm-muted">Vault vazio. Toque em ＋ para começar.</p>}
            </section>
          </>
        )}
      </main>
      <footer className="hm-bar">
        <SyncPill />
        <button type="button" className="hm-fab" onClick={() => setCreating(true)} aria-label="Nova nota ou board">
          <IconPlus />
        </button>
      </footer>
      {creating && <NewFileSheet onClose={() => setCreating(false)} />}
    </>
  )
}
