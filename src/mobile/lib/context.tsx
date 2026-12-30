// O que todas as telas precisam: motor, navegação, árvore, estado do sync e avisos.
import { createContext, useContext } from 'react'
import type { Appearance } from '@renderer/lib/appearance'
import type { TreeNode } from '@shared/types'
import type { EngineState, MobileEngine, MobileVault } from '../engine/types'
import type { Route } from './nav'

export interface AppContextValue {
  engine: MobileEngine
  vault: MobileVault | null
  tree: TreeNode[]
  state: EngineState
  appearance: Appearance
  route: Route
  go: (route: Route) => void
  back: () => void
  /** troca a tela e esquece o histórico (entrar, trocar de vault, sair) */
  reset: (route: Route) => void
  replace: (route: Route) => void
  toast: (message: string) => void
  /** grava o que estiver pendente e sincroniza */
  sync: () => Promise<void>
  refreshTree: () => Promise<void>
  /** reabre o painel do conflito adiado */
  showConflicts: (path?: string) => void
  onSignedIn: () => Promise<void>
  onVaultOpened: (vault: MobileVault) => void
  signOut: () => Promise<void>
}

export const AppContext = createContext<AppContextValue | null>(null)

export function useApp(): AppContextValue {
  const value = useContext(AppContext)
  if (!value) throw new Error('AppContext ausente')
  return value
}
