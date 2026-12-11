import type { HeftDocument } from '@shared/types'
import type { FontKey } from '@shared/palette'

export type Theme = 'light' | 'dark'

/** Contrato entre o shell (abas) e os editores. */
export interface EditorProps {
  /** documento aberto; trocar de aba remonta o editor (key = caminho) */
  doc: HeftDocument
  theme: Theme
  /** fonte efetiva do documento (doc.font ?? padrão do app). Use `fontOption(font).css`. */
  font: FontKey
  /** aplica um patch ao documento; o shell salva com debounce */
  onChange: (patch: Partial<HeftDocument>) => void
  /** títulos de todos os sketches do vault (para autocomplete de [[ ]]) */
  linkTargets: string[]
  /** abrir [[alvo]]: o shell resolve pelo título e abre/cria a aba */
  onOpenLink: (target: string) => void
}
