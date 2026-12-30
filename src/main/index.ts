import { app, BrowserWindow, ipcMain, Menu, shell, nativeTheme } from 'electron'
import { join } from 'node:path'
import { IPC, type MenuAction, type SyncOptions } from '../shared/types'
import * as vault from './vault'
import * as github from './github'

let win: BrowserWindow | null = null

function send(channel: string, payload: unknown): void {
  win?.webContents.send(channel, payload)
}

function menuAction(action: MenuAction) {
  return () => send(IPC.menu, action)
}

function buildMenu(): void {
  const isMac = process.platform === 'darwin'
  const template: Electron.MenuItemConstructorOptions[] = [
    ...(isMac ? [{ role: 'appMenu' as const }] : []),
    {
      label: 'Arquivo',
      submenu: [
        { label: 'Novo sketch', accelerator: 'CmdOrCtrl+N', click: menuAction('new-sketch') },
        { label: 'Nova aba', accelerator: 'CmdOrCtrl+T', click: menuAction('new-sketch') },
        { label: 'Nova pasta', accelerator: 'CmdOrCtrl+Shift+N', click: menuAction('new-folder') },
        { type: 'separator' },
        { label: 'Abrir pasta…', accelerator: 'CmdOrCtrl+O', click: menuAction('open-vault') },
        { type: 'separator' },
        { label: 'Sincronizar com GitHub', accelerator: 'CmdOrCtrl+Shift+S', click: menuAction('sync') },
        { type: 'separator' },
        { label: 'Fechar aba', accelerator: 'CmdOrCtrl+W', click: menuAction('close-tab') }
      ]
    },
    { role: 'editMenu' },
    {
      label: 'Visualizar',
      submenu: [
        { label: 'Alternar Visual / Markdown', accelerator: 'CmdOrCtrl+E', click: menuAction('toggle-mode') },
        { label: 'Mostrar/ocultar barra lateral', accelerator: 'CmdOrCtrl+\\', click: menuAction('toggle-sidebar') },
        { label: 'Tema claro/escuro', accelerator: 'CmdOrCtrl+Shift+L', click: menuAction('toggle-theme') },
        { type: 'separator' },
        { label: 'Próxima aba', accelerator: 'Ctrl+Tab', click: menuAction('next-tab') },
        { label: 'Aba anterior', accelerator: 'Ctrl+Shift+Tab', click: menuAction('prev-tab') },
        { type: 'separator' },
        { role: 'reload' },
        { role: 'toggleDevTools' },
        { role: 'togglefullscreen' }
      ]
    },
    { role: 'windowMenu' },
    {
      role: 'help',
      submenu: [
        {
          label: 'Apartt Heft no GitHub',
          click: () => shell.openExternal('https://github.com/Thisistevin/apartt-heft')
        }
      ]
    }
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

function createWindow(): void {
  win = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 760,
    minHeight: 480,
    show: false,
    title: 'Apartt Heft',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    trafficLightPosition: { x: 14, y: 14 },
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#121212' : '#fafaf7',
    icon: join(__dirname, '../../build/icon.png'),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false
    }
  })
  win.on('ready-to-show', () => win?.show())
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('http://localhost') && !url.startsWith('file://')) {
      e.preventDefault()
      if (/^https?:/.test(url)) shell.openExternal(url)
    }
  })
  if (process.env.ELECTRON_RENDERER_URL) {
    win.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    win.loadFile(join(__dirname, '../renderer/index.html'))
  }
  win.on('closed', () => {
    win = null
  })
}

function registerIpc(): void {
  const h = ipcMain.handle.bind(ipcMain)
  const log = (stream: 'stdout' | 'stderr' | 'info', text: string): void =>
    send(IPC.processLog, { stream, text })
  const onChange = (e: unknown): void => send(IPC.vaultChanged, e)

  h(IPC.openVaultDialog, () => vault.openVaultDialog(win, onChange))
  h(IPC.createVaultDialog, () => vault.createVaultDialog(win, onChange))
  h(IPC.openVault, (_e, root: string) => vault.openVault(root, onChange))
  h(IPC.getVault, () => vault.getVault())
  h(IPC.listTree, () => vault.listTree())
  h(IPC.readFile, (_e, rel: string) => vault.readFile(rel))
  h(IPC.writeFile, (_e, rel: string, content: string, seen?: string) => vault.writeFile(rel, content, seen))
  h(IPC.createFolder, (_e, rel: string) => vault.createFolder(rel))
  h(IPC.rename, (_e, from: string, to: string) => vault.rename(from, to))
  h(IPC.trash, (_e, rel: string) => vault.trash(rel))
  h(IPC.reveal, (_e, rel: string) => vault.reveal(rel))

  h(IPC.ghStatus, () => github.ghStatus())
  h(IPC.ghInstall, () => github.ghInstall(log))
  h(IPC.ghLogin, () => github.ghLogin(log, (code) => send(IPC.ghLoginCode, code)))
  h(IPC.ghListRepos, () => github.ghListRepos())
  h(IPC.ghCloneDialog, async (_e, nwo: string) => {
    const root = await github.ghCloneDialog(win, nwo, log)
    return root ? vault.openVault(root, onChange) : null
  })
  h(IPC.gitStatus, () => github.gitStatus(vault.requireRoot()))
  h(IPC.gitInit, () => github.gitInit(vault.requireRoot(), log))
  h(IPC.ghCreateRepo, (_e, name: string, isPrivate: boolean) =>
    github.ghCreateRepo(vault.requireRoot(), name, isPrivate, log)
  )
  h(IPC.sync, (_e, options: SyncOptions) => {
    const root = vault.requireRoot()
    // O envio automático de um vault não pode valer para outro aberto nesse meio-tempo.
    if (options?.root !== root) throw new Error('O vault aberto mudou. Sincronize de novo.')
    return github.sync(root, options, log)
  })
  h(IPC.checkRemote, () => github.checkRemote(vault.requireRoot()))
  h(IPC.openExternal, (_e, url: string) => {
    if (/^https?:\/\//.test(url)) return shell.openExternal(url)
    return undefined
  })
}

app.setName('Apartt Heft')
app.whenReady().then(() => {
  registerIpc()
  buildMenu()
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  vault.closeVault()
  if (process.platform !== 'darwin') app.quit()
})
