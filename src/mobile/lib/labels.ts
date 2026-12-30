// Textos de estado do sync e de conflito, em palavras simples.
import type { ConflictChoice, ConflictInfo } from '../../shared/sync'
import type { EngineState } from '../engine/types'

export type SyncTone = 'ok' | 'busy' | 'warn' | 'bad'

const count = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`

export function syncLabel(state: EngineState): { text: string; tone: SyncTone } {
  const conflicts = state.conflicts.length
  const waiting = count(state.pending, 'alteração só neste iPhone', 'alterações só neste iPhone')
  if (state.phase === 'auth') return { text: 'Acesso recusado pelo GitHub', tone: 'bad' }
  if (conflicts) return { text: count(conflicts, 'conflito', 'conflitos'), tone: 'bad' }
  if (state.phase === 'offline') return { text: state.pending ? `Offline · ${waiting}` : 'Offline', tone: 'warn' }
  if (state.phase === 'syncing') return { text: state.pending ? 'Enviando…' : 'Sincronizando…', tone: 'busy' }
  if (state.phase === 'error') return { text: state.message ?? 'Não deu para sincronizar', tone: 'bad' }
  if (state.pending) return { text: waiting, tone: 'warn' }
  return { text: 'Sincronizado', tone: 'ok' }
}

export interface ChoiceButton {
  choice: ConflictChoice
  label: string
}

/** Opções do conflito; a primeira é a destacada, sempre a que não perde nada. */
export function conflictChoices(c: ConflictInfo): ChoiceButton[] {
  if (c.localDeleted) {
    return [
      { choice: 'theirs', label: 'Trazer a do GitHub' },
      { choice: 'mine', label: 'Manter apagado' }
    ]
  }
  if (c.remoteSha === null) {
    return [
      { choice: 'mine', label: 'Manter a deste iPhone' },
      { choice: 'theirs', label: 'Apagar também aqui' }
    ]
  }
  return [
    { choice: 'both', label: 'Manter as duas' },
    { choice: 'mine', label: 'Manter a deste iPhone' },
    { choice: 'theirs', label: 'Usar a do GitHub' }
  ]
}

export function conflictStory(c: ConflictInfo): string {
  const who = c.remoteDevice ? `em “${c.remoteDevice}”` : 'em outro aparelho'
  if (c.localDeleted) return `Você apagou este arquivo aqui, mas ele foi alterado ${who}.`
  if (c.remoteSha === null) return `Você alterou este arquivo aqui, mas ele foi apagado ${who}.`
  return `Este arquivo mudou aqui e também ${who}.`
}

export function formatWhen(iso: string | undefined): string {
  if (!iso) return ''
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }).format(date)
}

export const conflictKey = (c: ConflictInfo): string => `${c.path}\n${c.remoteSha}`
