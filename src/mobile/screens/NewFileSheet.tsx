import { useState } from 'react'
import { errMessage } from '@renderer/lib/errors'
import Sheet from '../ui/Sheet'
import Segmented from '../ui/Segmented'
import { useApp } from '../lib/context'
import { createFile, folderList, type NewKind } from '../lib/files'

export default function NewFileSheet({ onClose }: { onClose: () => void }): React.JSX.Element {
  const { engine, vault, tree, go, refreshTree } = useApp()
  const [kind, setKind] = useState<NewKind>('note')
  const [name, setName] = useState('')
  const [dir, setDir] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  const create = async (e: React.FormEvent): Promise<void> => {
    e.preventDefault()
    if (busy || !vault) return
    setBusy(true)
    try {
      const path = await createFile(engine, vault.nwo, kind, dir, name)
      await refreshTree()
      onClose()
      go({ name: 'file', path })
    } catch (err) {
      setError(errMessage(err))
      setBusy(false)
    }
  }

  return (
    <Sheet title="Novo" onClose={onClose}>
      <form className="hm-form" onSubmit={(e) => void create(e)}>
        <Segmented
          label="Tipo"
          value={kind}
          options={[
            { value: 'note', label: 'Nota' },
            { value: 'board', label: 'Board' }
          ]}
          onChange={setKind}
        />
        <label htmlFor="hm-new-name">Nome</label>
        <input
          id="hm-new-name"
          className="hm-input"
          autoFocus
          value={name}
          enterKeyHint="done"
          placeholder={kind === 'note' ? 'Ideias da semana' : 'Lançamento'}
          onChange={(e) => {
            setName(e.target.value)
            setError('')
          }}
        />
        <label htmlFor="hm-new-dir">Pasta</label>
        <select id="hm-new-dir" className="hm-input" value={dir} onChange={(e) => setDir(e.target.value)}>
          <option value="">Raiz do vault</option>
          {folderList(tree).map((f) => (
            <option key={f} value={f}>
              {f}
            </option>
          ))}
        </select>
        {error && (
          <p className="hm-error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="hm-btn primary" disabled={!name.trim() || busy}>
          Criar
        </button>
      </form>
    </Sheet>
  )
}
