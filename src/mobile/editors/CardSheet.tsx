import { useState } from 'react'
import { PALETTE } from '@shared/palette'
import { extractWikilinks, type BoardData } from '@shared/types'
import { RoughCheck } from '@renderer/editors/visual/Rough'
import Sheet from '../ui/Sheet'
import { deleteCard, findCard, moveCard, patchCard } from './boardOps'

interface Props {
  board: BoardData
  cardId: string
  change: (fn: (b: BoardData) => BoardData) => void
  onOpenLink: (target: string) => void
  onClose: () => void
}

/** Edição do cartão. Cada tecla já vale: fechar nunca perde o que foi escrito. */
export default function CardSheet({ board, cardId, change, onOpenLink, onClose }: Props): React.JSX.Element | null {
  const [step, setStep] = useState<'edit' | 'move' | 'delete'>('edit')
  const found = findCard(board, cardId)
  const [toList, setToList] = useState(found?.list.id ?? '')
  const [toIndex, setToIndex] = useState(found?.index ?? 0)
  if (!found) return null
  const { card, list } = found
  const patch = (p: Parameters<typeof patchCard>[2]): void => change((b) => patchCard(b, cardId, p))
  const links = [...new Set([...extractWikilinks(card.title), ...extractWikilinks(card.description ?? '')])]
  const target = board.lists.find((l) => l.id === toList)
  const others = target?.cards.filter((c) => c.id !== cardId) ?? []

  return (
    <Sheet title={step === 'move' ? 'Mover para…' : `Cartão em “${list.title}”`} onClose={onClose}>
      {step === 'edit' && (
        <>
          <div className="hm-title-row">
            <button
              type="button"
              className="hm-check"
              aria-pressed={!!card.done}
              aria-label={card.done ? 'Marcar como não feito' : 'Marcar como feito'}
              onClick={() => patch({ done: !card.done })}
            >
              <RoughCheck seed={card.id} checked={!!card.done} />
            </button>
            <textarea
              className="hm-input"
              rows={2}
              aria-label="Título do cartão"
              value={card.title}
              onChange={(e) => patch({ title: e.target.value })}
            />
          </div>
          <textarea
            className="hm-input"
            rows={4}
            aria-label="Descrição"
            placeholder="Descrição… use [[Nome]] para ligar a outro arquivo"
            value={card.description ?? ''}
            onChange={(e) => patch({ description: e.target.value || undefined })}
          />
          {links.length > 0 && (
            <div className="hm-chips">
              {links.map((l) => (
                <button key={l} type="button" className="hm-btn" onClick={() => onOpenLink(l)}>
                  {l}
                </button>
              ))}
            </div>
          )}
          <div className="hm-swatches" role="group" aria-label="Cor do cartão">
            <button
              type="button"
              className="hm-swatch none"
              aria-label="Sem cor"
              aria-pressed={!card.color}
              onClick={() => patch({ color: undefined })}
            >
              <span />
            </button>
            {PALETTE.map((c) => (
              <button
                key={c.key}
                type="button"
                className="hm-swatch"
                aria-label={c.name}
                aria-pressed={card.color === c.key}
                onClick={() => patch({ color: c.key })}
              >
                <span style={{ background: c.base }} />
              </button>
            ))}
          </div>
          <div className="hm-actions">
            <button
              type="button"
              className="hm-btn"
              onClick={() => {
                setToList(list.id)
                setToIndex(found.index)
                setStep('move')
              }}
            >
              Mover para…
            </button>
            <button type="button" className="hm-btn danger" onClick={() => setStep('delete')}>
              Excluir
            </button>
            <button type="button" className="hm-btn primary" onClick={onClose}>
              Pronto
            </button>
          </div>
        </>
      )}
      {step === 'move' && (
        <div className="hm-form">
          <label htmlFor="hm-move-list">Lista</label>
          <select
            id="hm-move-list"
            className="hm-input"
            value={toList}
            onChange={(e) => {
              setToList(e.target.value)
              setToIndex(e.target.value === list.id ? found.index : 0)
            }}
          >
            {board.lists.map((l) => (
              <option key={l.id} value={l.id}>
                {l.title || 'Sem título'}
              </option>
            ))}
          </select>
          <label htmlFor="hm-move-pos">Posição</label>
          <select id="hm-move-pos" className="hm-input" value={toIndex} onChange={(e) => setToIndex(Number(e.target.value))}>
            <option value={0}>No topo</option>
            {others.map((c, i) => (
              <option key={c.id} value={i + 1}>
                Depois de “{c.title.slice(0, 40) || 'Sem título'}”
              </option>
            ))}
          </select>
          <button
            type="button"
            className="hm-btn primary"
            onClick={() => {
              change((b) => moveCard(b, cardId, toList, toIndex))
              onClose()
            }}
          >
            Mover
          </button>
          <button type="button" className="hm-btn" onClick={() => setStep('edit')}>
            Voltar
          </button>
        </div>
      )}
      {step === 'delete' && (
        <div className="hm-stack">
          <p>Excluir o cartão “{card.title || 'Sem título'}”?</p>
          <button
            type="button"
            className="hm-btn danger"
            onClick={() => {
              change((b) => deleteCard(b, cardId))
              onClose()
            }}
          >
            Excluir cartão
          </button>
          <button type="button" className="hm-btn" onClick={() => setStep('edit')}>
            Cancelar
          </button>
        </div>
      )}
    </Sheet>
  )
}
