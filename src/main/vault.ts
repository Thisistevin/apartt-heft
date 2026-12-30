import { randomUUID } from 'node:crypto'
import { existsSync, watch, type FSWatcher } from 'node:fs'
import { lstat, mkdir, open, readdir, readFile as readText, realpath, rename as move, stat, unlink, writeFile as writeText } from 'node:fs/promises'
import { basename, dirname, isAbsolute, join, relative, resolve, sep, win32 } from 'node:path'
import { dialog, shell, type BrowserWindow } from 'electron'
import { AGENTS_FILE, AGENTS_GUIDE } from './agentsGuide'
import { conflictCopyPath, sameContent } from '../shared/sync'
import { newDocument, serializeDocument, type TreeNode, type VaultChangeEvent, type VaultInfo } from '../shared/types'

type OnChange = (e: VaultChangeEvent) => void

interface OpenVault {
  info: VaultInfo
  realRoot: string
  watcher: FSWatcher
  timer?: ReturnType<typeof setTimeout>
  changed: Set<string>
}

const temporaryPrefix = '.heft-write-'
let current: OpenVault | null = null
let pendingMutation = Promise.resolve()

function isMissing(error: unknown): boolean {
  return (error as NodeJS.ErrnoException).code === 'ENOENT'
}

async function inspect(path: string) {
  return lstat(path).catch((error: unknown) => {
    if (!isMissing(error)) throw error
    return undefined
  })
}

function requireVault(): OpenVault {
  if (!current) throw new Error('Nenhum vault está aberto.')
  return current
}

function isWithin(root: string, path: string): boolean {
  const rel = relative(root, path)
  return rel !== '..' && !rel.startsWith(`..${sep}`) && !isAbsolute(rel)
}

async function resolveSafe(rel: string, vault = requireVault()): Promise<string> {
  if (!rel || rel.includes('\0') || isAbsolute(rel) || win32.parse(rel).root || rel.split(/[\\/]/).includes('..')) {
    throw new Error('O caminho precisa estar dentro do vault.')
  }
  const { realRoot } = vault
  const target = resolve(realRoot, rel)
  if (target === realRoot || !isWithin(realRoot, target) || await realpath(realRoot) !== realRoot) {
    throw new Error('O caminho precisa estar dentro do vault.')
  }

  // Verifica os ancestrais existentes mesmo quando o destino ainda não existe.
  let path = realRoot
  for (const component of relative(realRoot, target).split(sep)) {
    path = join(path, component)
    const entry = await inspect(path)
    if (!entry) break
    if (entry.isSymbolicLink()) {
      const destination = await realpath(path).catch((error: unknown) => {
        if (!isMissing(error)) throw error
        throw new Error('O link simbólico aponta para um destino que não existe.')
      })
      if (!isWithin(realRoot, destination)) {
        throw new Error('O link simbólico aponta para fora do vault.')
      }
    }
  }
  return target
}

/** Roda sem nenhuma gravação do app ao mesmo tempo (o git também passa por aqui ao trocar arquivos). */
export async function exclusive<T>(operation: () => Promise<T>): Promise<T> {
  const result = pendingMutation.then(operation)
  pendingMutation = result.then(() => undefined, () => undefined)
  return result
}

async function mutate<T>(operation: (vault: OpenVault) => Promise<T>): Promise<T> {
  const vault = requireVault()
  return exclusive(() => operation(vault))
}

async function chooseDirectory(win: BrowserWindow | null, title: string): Promise<string | null> {
  const options: Electron.OpenDialogOptions = { title, properties: ['openDirectory', 'createDirectory'] }
  const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options)
  return result.canceled ? null : result.filePaths[0] ?? null
}

export async function openVaultDialog(win: BrowserWindow | null, onChange: OnChange): Promise<VaultInfo | null> {
  const root = await chooseDirectory(win, 'Abrir pasta do vault')
  return root ? openVault(root, onChange) : null
}

export async function createVaultDialog(win: BrowserWindow | null, onChange: OnChange): Promise<VaultInfo | null> {
  const root = await chooseDirectory(win, 'Selecione ou crie uma pasta para o vault')
  if (!root) return null
  const vault = await activateVault(root, onChange)
  if ((await readdir(vault.realRoot)).length === 0) {
    const welcome = newDocument('markdown')
    welcome.markdown = [
      '# Bem-vindo ao Apartt Heft!',
      '',
      'Abra seus sketches em abas para alternar entre eles. Use o modo Visual para desenhar ou organizar cartões e o modo Markdown para escrever.',
      '',
      'Conecte sketches com `[[links]]`, como `[[Meu sketch]]`. Use a sincronização com o GitHub para guardar e compartilhar seu vault.'
    ].join('\n')
    const path = await resolveSafe('Bem-vindo.heft.json', vault)
    await writeText(path, serializeDocument(welcome), { flag: 'wx' }).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== 'EEXIST') throw error
    })
  }
  await writeAgentsGuide(vault)
  return vault.info
}

/** Cria o AGENTS.md do vault novo; se já existir um (qualquer caixa), não toca nele. */
async function writeAgentsGuide(vault: OpenVault): Promise<void> {
  const existing = (await readdir(vault.realRoot)).some((name) => name.toLowerCase() === AGENTS_FILE.toLowerCase())
  if (existing) return
  const path = await resolveSafe(AGENTS_FILE, vault)
  await writeText(path, AGENTS_GUIDE, { flag: 'wx' }).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== 'EEXIST') throw error
  })
}

export async function openVault(root: string, onChange: OnChange): Promise<VaultInfo | null> {
  return (await activateVault(root, onChange)).info
}

async function activateVault(root: string, onChange: OnChange): Promise<OpenVault> {
  if (!root) throw new Error('Selecione uma pasta para abrir o vault.')
  const absolute = resolve(root)
  const directory = await stat(absolute).catch((error: unknown) => {
    if (isMissing(error)) throw new Error('A pasta do vault não existe.')
    throw error
  })
  if (!directory.isDirectory()) throw new Error('O vault precisa ser uma pasta.')
  const realRoot = await realpath(absolute)
  const info = { root: absolute, name: basename(absolute) || absolute }
  const watcher = watch(realRoot, { recursive: true }, (_event, filename) => {
    if (filename?.split(sep).some((part) =>
      part === '.git' || part === 'node_modules' || part === '.DS_Store' || part.startsWith(temporaryPrefix)
    )) return
    if (filename) vault.changed.add(filename.split(sep).join('/'))
    scheduleRescan()
  })
  const vault: OpenVault = { info, realRoot, watcher, changed: new Set() }
  function scheduleRescan(): void {
    if (current !== vault) return
    clearTimeout(vault.timer)
    vault.timer = setTimeout(() => {
      vault.timer = undefined
      if (current !== vault) return
      const paths = [...vault.changed]
      vault.changed.clear()
      // Eventos por caminho (o renderer recarrega abas / fecha abas de arquivos apagados)
      // e um 'rescan' final para a árvore.
      void Promise.all(paths.map(async (rel) => {
        const info = await stat(join(realRoot, rel)).catch(() => null)
        const kind: VaultChangeEvent['kind'] = info ? (info.isDirectory() ? 'addDir' : 'change') : 'unlink'
        return { kind, path: rel }
      })).then((events) => {
        if (current !== vault) return
        for (const e of events) onChange(e)
        onChange({ kind: 'rescan', path: '' })
      })
    }, 150)
  }
  watcher.on('error', () => {
    watcher.close()
    scheduleRescan()
  })
  closeVault()
  current = vault
  return vault
}

export function getVault(): VaultInfo | null {
  return current?.info ?? null
}

export function requireRoot(): string {
  return requireVault().info.root
}

export async function listTree(): Promise<TreeNode[]> {
  const { realRoot } = requireVault()

  async function list(directory: string, prefix: string): Promise<TreeNode[]> {
    if (await realpath(directory) !== directory) {
      if (prefix) return []
      throw new Error('A pasta do vault mudou de lugar.')
    }
    const entries = (await readdir(directory, { withFileTypes: true }))
      .filter((entry) => !entry.name.startsWith('.') && entry.name !== 'node_modules' && !entry.isSymbolicLink())
      .sort((a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) ||
        a.name.localeCompare(b.name, 'pt-BR', { numeric: true, sensitivity: 'base' }))

    return Promise.all(entries.map(async (entry): Promise<TreeNode> => {
      const path = prefix + entry.name
      if (!entry.isDirectory()) return { name: entry.name, path, kind: 'file' }
      const children = await list(join(directory, entry.name), `${path}/`).catch((error: unknown) => {
        if (isMissing(error)) return []
        throw error
      })
      return { name: entry.name, path, kind: 'dir', children }
    }))
  }

  return list(realRoot, '')
}

export async function readFile(rel: string): Promise<string> {
  return readText(await resolveSafe(rel), 'utf8')
}

export async function writeFile(rel: string, content: string, seen?: string): Promise<string | void> {
  return mutate(async (vault) => {
    const path = await resolveSafe(rel, vault)
    const parent = dirname(path)
    await mkdir(parent, { recursive: true })
    const existing = await inspect(path)
    // O arquivo mudou por fora (ex.: baixado do GitHub) durante a edição: guarda essa versão antes de gravar.
    let copy: string | undefined
    if (seen !== undefined && existing) {
      const disk = await readText(path, 'utf8')
      if (!sameContent(rel, disk, seen) && !sameContent(rel, disk, content)) {
        copy = conflictCopyPath(rel, 'outra versão', new Date(), (p) => existsSync(join(vault.realRoot, p)))
        await writeText(await resolveSafe(copy, vault), disk, { flag: 'wx' })
      }
    }
    const temporary = join(parent, `${temporaryPrefix}${randomUUID()}.tmp`)
    const file = await open(temporary, 'wx')
    let renamed = false
    try {
      try {
        await file.writeFile(content, 'utf8')
        if (existing?.isFile()) await file.chmod(existing.mode & 0o777)
      } finally {
        await file.close()
      }
      await move(temporary, path)
      renamed = true
    } finally {
      if (!renamed) {
        await unlink(temporary).catch((error: unknown) => {
          if (!isMissing(error)) throw error
        })
      }
    }
    return copy
  })
}

export async function createFolder(rel: string): Promise<void> {
  return mutate(async (vault) => {
    await mkdir(await resolveSafe(rel, vault), { recursive: true })
  })
}

export async function rename(from: string, to: string): Promise<void> {
  return mutate(async (vault) => {
    const source = await resolveSafe(from, vault)
    const destination = await resolveSafe(to, vault)
    await mkdir(dirname(destination), { recursive: true })
    if (await inspect(destination)) throw new Error('Já existe um arquivo ou uma pasta no destino.')
    await move(source, destination)
  })
}

export async function trash(rel: string): Promise<void> {
  return mutate(async (vault) => shell.trashItem(await resolveSafe(rel, vault)))
}

export async function reveal(rel: string): Promise<void> {
  shell.showItemInFolder(await resolveSafe(rel))
}

export function closeVault(): void {
  if (!current) return
  clearTimeout(current.timer)
  current.watcher.close()
  current = null
}
