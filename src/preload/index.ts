import { contextBridge, ipcRenderer, IpcRendererEvent } from 'electron'
import { IPC, type HeftApi } from '../shared/types'

function on<T>(channel: string, cb: (payload: T) => void): () => void {
  const listener = (_e: IpcRendererEvent, payload: T): void => cb(payload)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

const api: HeftApi = {
  platform: process.platform,
  openVaultDialog: () => ipcRenderer.invoke(IPC.openVaultDialog),
  createVaultDialog: () => ipcRenderer.invoke(IPC.createVaultDialog),
  openVault: (root) => ipcRenderer.invoke(IPC.openVault, root),
  getVault: () => ipcRenderer.invoke(IPC.getVault),
  listTree: () => ipcRenderer.invoke(IPC.listTree),
  readFile: (rel) => ipcRenderer.invoke(IPC.readFile, rel),
  writeFile: (rel, content, seen) => ipcRenderer.invoke(IPC.writeFile, rel, content, seen),
  createFolder: (rel) => ipcRenderer.invoke(IPC.createFolder, rel),
  rename: (from, to) => ipcRenderer.invoke(IPC.rename, from, to),
  trash: (rel) => ipcRenderer.invoke(IPC.trash, rel),
  revealInFinder: (rel) => ipcRenderer.invoke(IPC.reveal, rel),
  onVaultChanged: (cb) => on(IPC.vaultChanged, cb),
  ghStatus: () => ipcRenderer.invoke(IPC.ghStatus),
  ghInstall: () => ipcRenderer.invoke(IPC.ghInstall),
  ghLogin: () => ipcRenderer.invoke(IPC.ghLogin),
  ghListRepos: () => ipcRenderer.invoke(IPC.ghListRepos),
  ghCloneDialog: (nwo) => ipcRenderer.invoke(IPC.ghCloneDialog, nwo),
  gitStatus: () => ipcRenderer.invoke(IPC.gitStatus),
  gitInit: () => ipcRenderer.invoke(IPC.gitInit),
  ghCreateRepo: (name, isPrivate) => ipcRenderer.invoke(IPC.ghCreateRepo, name, isPrivate),
  sync: (options) => ipcRenderer.invoke(IPC.sync, options),
  checkRemote: () => ipcRenderer.invoke(IPC.checkRemote),
  onProcessLog: (cb) => on(IPC.processLog, cb),
  onGhLoginCode: (cb) => on(IPC.ghLoginCode, cb),
  openExternal: (url) => ipcRenderer.invoke(IPC.openExternal, url),
  onMenu: (cb) => on(IPC.menu, cb)
}

contextBridge.exposeInMainWorld('heft', api)
