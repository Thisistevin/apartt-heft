// STUB: implementação delegada (T04). Mantenha estas assinaturas.
import type { BrowserWindow } from 'electron'
import type { TreeNode, VaultChangeEvent, VaultInfo } from '../shared/types'

type OnChange = (e: VaultChangeEvent) => void
const NI = (): never => {
  throw new Error('not implemented')
}

export async function openVaultDialog(_win: BrowserWindow | null, _onChange: OnChange): Promise<VaultInfo | null> { return NI() }
export async function createVaultDialog(_win: BrowserWindow | null, _onChange: OnChange): Promise<VaultInfo | null> { return NI() }
export async function openVault(_root: string, _onChange: OnChange): Promise<VaultInfo | null> { return NI() }
export function getVault(): VaultInfo | null { return null }
export function requireRoot(): string { return NI() }
export async function listTree(): Promise<TreeNode[]> { return [] }
export async function readFile(_rel: string): Promise<string> { return NI() }
export async function writeFile(_rel: string, _content: string): Promise<void> { return NI() }
export async function createFolder(_rel: string): Promise<void> { return NI() }
export async function rename(_from: string, _to: string): Promise<void> { return NI() }
export async function trash(_rel: string): Promise<void> { return NI() }
export async function reveal(_rel: string): Promise<void> { return NI() }
export function closeVault(): void {}
