import { useEffect } from 'react'
import type { ConflictChoice, ConflictInfo } from '@shared/sync'
import { titleFromPath } from '@shared/types'
import { currentDevice, THIS_COMPUTER } from '../lib/device'
import Modal from './ui/Modal'

interface Props {
  conflict: ConflictInfo
  position: number
  total: number
  onAnswer: (choice: ConflictChoice) => void
  /** fechar adia: nada é enviado */
  onPostpone: () => void
}

/** "no iPhone", "em Trabalho" ou "em outro aparelho". */
function whereLabel(device?: string): string {
  if (!device || device === currentDevice().name) return 'em outro aparelho'
  return /^(iphone|ipad|mac|computador)/i.test(device) ? `no ${device}` : `em ${device}`
}

/** ", hoje às 14:32" */
function whenLabel(iso?: string): string {
  if (!iso) return ''
  const at = new Date(iso)
  const time = at.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
  const yesterday = new Date()
  yesterday.setDate(yesterday.getDate() - 1)
  if (at.toDateString() === new Date().toDateString()) return `, hoje às ${time}`
  if (at.toDateString() === yesterday.toDateString()) return `, ontem às ${time}`
  return `, em ${at.toLocaleDateString('pt-BR')} às ${time}`
}

export default function ConflictModal({ conflict, position, total, onAnswer, onPostpone }: Props): React.JSX.Element {
  const { path, remoteSha, localDeleted, remoteDevice, remoteAt } = conflict
  // a pergunta pode surgir no meio da digitação: o teclado não segue escrevendo no editor atrás dela
  useEffect(() => (document.activeElement as HTMLElement | null)?.blur(), [])

  const origin = whereLabel(remoteDevice) + whenLabel(remoteAt)

  // Com um dos lados apagado só há duas saídas: manter o arquivo ou apagar nos dois.
  let message = `Este arquivo também foi alterado ${origin}.`
  let options: { choice: ConflictChoice; label: string }[] = [
    { choice: 'theirs', label: 'Usar a do GitHub' },
    { choice: 'mine', label: `Manter a deste ${THIS_COMPUTER}` },
    { choice: 'both', label: 'Manter as duas' }
  ]
  if (remoteSha === null) {
    message = `Este arquivo foi apagado ${origin}, mas você o alterou neste ${THIS_COMPUTER}.`
    options = [
      { choice: 'theirs', label: 'Apagar aqui também' },
      { choice: 'mine', label: 'Manter o arquivo' }
    ]
  } else if (localDeleted) {
    message = `Você apagou este arquivo neste ${THIS_COMPUTER}, mas ele foi alterado ${origin}.`
    options = [
      { choice: 'mine', label: 'Apagar no GitHub também' },
      { choice: 'theirs', label: 'Manter o arquivo' }
    ]
  }

  return (
    <Modal
      title={titleFromPath(path) + (total > 1 ? ` (${position} de ${total})` : '')}
      width={640}
      onClose={onPostpone}
      footer={options.map(({ choice, label }, i) => (
        <button
          key={choice}
          className={'btn' + (i === options.length - 1 ? ' primary' : '')}
          onClick={() => onAnswer(choice)}
        >
          {label}
        </button>
      ))}
    >
      <p className="modal-text">{message}</p>
      <p className="modal-text muted conflict-path">{path}</p>
      <p className="modal-text muted">
        {position < total ? 'Depois da última escolha, o vault inteiro é sincronizado.' : 'Sua escolha sincroniza o vault inteiro.'}
      </p>
    </Modal>
  )
}
