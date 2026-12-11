// STUB: implementação delegada (T04). Mantenha estas assinaturas.
import type { BrowserWindow } from 'electron'
import type { GhStatus, GitStatus, RemoteRepo, SyncResult } from '../shared/types'

export type Log = (stream: 'stdout' | 'stderr' | 'info', text: string) => void
const NI = (): never => {
  throw new Error('not implemented')
}

export async function ghStatus(): Promise<GhStatus> { return { ghInstalled: false, brewInstalled: false, loggedIn: false } }
export async function ghInstall(_log: Log): Promise<boolean> { return NI() }
export async function ghLogin(_log: Log, _onCode: (code: string) => void): Promise<boolean> { return NI() }
export async function ghListRepos(): Promise<RemoteRepo[]> { return [] }
/** Pergunta a pasta-destino, clona o repo e devolve o caminho absoluto do clone. */
export async function ghCloneDialog(_win: BrowserWindow | null, _nwo: string, _log: Log): Promise<string | null> { return NI() }
export async function gitStatus(_root: string): Promise<GitStatus> { return { isRepo: false, hasRemote: false, dirty: 0, ahead: 0, behind: 0 } }
export async function gitInit(_root: string, _log: Log): Promise<void> { return NI() }
export async function ghCreateRepo(_root: string, _name: string, _isPrivate: boolean, _log: Log): Promise<SyncResult> { return NI() }
export async function sync(_root: string, _log: Log): Promise<SyncResult> { return NI() }
