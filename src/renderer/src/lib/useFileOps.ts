import { useCallback, useRef } from 'react'
import {
  HEFT_EXT,
  fileExt,
  newDocument,
  serializeDocument,
  titleFromPath,
  type TreeNode
} from '@shared/types'
import type { Ui } from '../components/ui/UiProvider'
import { cancelUnder, flushAll } from './docStore'
import { errMessage } from './errors'
import {
  allPathsLower,
  basename,
  dirname,
  findNode,
  isInside,
  joinPath,
  sanitizeName,
  sketchList,
  uniquePath
} from './paths'
import { remapMdFonts } from './mdFonts'
import type { TabsApi } from './useTabs'

interface Deps {
  rawTree: TreeNode[]
  reloadTree: () => Promise<void>
  tabs: TabsApi
  reveal: (dir: string) => void
  remapExpanded: (from: string, to: string) => void
  setSelected: (path: string) => void
  ui: Ui
  vaultRoot: string | null
}

export interface FileOps {
  createSketch: (dir?: string, base?: string) => Promise<string | null>
  createFolder: (dir: string, name: string) => Promise<boolean>
  renameNode: (path: string, name: string) => Promise<boolean>
  moveNode: (from: string, toDir: string) => Promise<void>
  trashNode: (path: string) => Promise<void>
  reveal: (path: string) => Promise<void>
  openLink: (target: string) => Promise<void>
}

export function useFileOps(deps: Deps): FileOps {
  const ref = useRef(deps)
  ref.current = deps

  const fail = (label: string, e: unknown): void =>
    ref.current.ui.toast(`${label}: ${errMessage(e)}`, 'error')

  const createSketch = useCallback(async (dir = '', base = 'Sem título') => {
    const d = ref.current
    const path = uniquePath(allPathsLower(d.rawTree), dir, base)
    try {
      await window.heft.writeFile(path, serializeDocument(newDocument()), '')
    } catch (e) {
      fail('Não foi possível criar o sketch', e)
      return null
    }
    d.reveal(dir)
    d.tabs.open(path)
    d.setSelected(path)
    await d.reloadTree()
    return path
  }, [])

  const createFolder = useCallback(async (dir: string, rawName: string) => {
    const d = ref.current
    const name = sanitizeName(rawName)
    if (!name) return false
    const path = joinPath(dir, name)
    if (allPathsLower(d.rawTree).has(path.toLowerCase())) {
      d.ui.toast('Já existe um item com esse nome.', 'error')
      return false
    }
    try {
      await window.heft.createFolder(path)
    } catch (e) {
      fail('Não foi possível criar a pasta', e)
      return false
    }
    d.reveal(dir)
    d.reveal(path)
    d.setSelected(path)
    await d.reloadTree()
    return true
  }, [])

  const renameNode = useCallback(async (path: string, rawName: string) => {
    const d = ref.current
    const node = findNode(d.rawTree, path)
    const isDir = node?.kind === 'dir'
    const ext = isDir ? '' : fileExt(path)
    const clean = sanitizeName(isDir ? rawName : rawName.endsWith(ext) ? rawName.slice(0, -ext.length) : rawName)
    if (!clean) return false
    const next = joinPath(dirname(path), clean + ext)
    if (next === path) return true
    if (next.toLowerCase() !== path.toLowerCase() && allPathsLower(d.rawTree).has(next.toLowerCase())) {
      d.ui.toast('Já existe um item com esse nome.', 'error')
      return false
    }
    try {
      await flushAll()
      await window.heft.rename(path, next)
    } catch (e) {
      fail('Não foi possível renomear', e)
      return false
    }
    d.tabs.remap(path, next)
    d.remapExpanded(path, next)
    if (d.vaultRoot) remapMdFonts(d.vaultRoot, path, next)
    d.setSelected(next)
    await d.reloadTree()
    return true
  }, [])

  const moveNode = useCallback(async (from: string, toDir: string) => {
    const d = ref.current
    if (dirname(from) === toDir) return
    if (isInside(toDir, from) && toDir !== '') {
      d.ui.toast('Não dá para mover uma pasta para dentro dela mesma.', 'error')
      return
    }
    const next = joinPath(toDir, basename(from))
    if (allPathsLower(d.rawTree).has(next.toLowerCase())) {
      d.ui.toast('Já existe um item com esse nome no destino.', 'error')
      return
    }
    try {
      await flushAll()
      await window.heft.rename(from, next)
    } catch (e) {
      fail('Não foi possível mover', e)
      return
    }
    d.tabs.remap(from, next)
    d.remapExpanded(from, next)
    if (d.vaultRoot) remapMdFonts(d.vaultRoot, from, next)
    d.reveal(toDir)
    await d.reloadTree()
  }, [])

  const trashNode = useCallback(async (path: string) => {
    const d = ref.current
    const node = findNode(d.rawTree, path)
    const isDir = node?.kind === 'dir'
    const label = isDir ? basename(path) : titleFromPath(path)
    const ok = await d.ui.confirm({
      title: isDir ? 'Excluir pasta?' : 'Excluir sketch?',
      message: isDir
        ? `"${label}" e tudo que está dentro dela irão para a Lixeira.`
        : `"${label}" irá para a Lixeira.`,
      confirmLabel: 'Excluir',
      danger: true
    })
    if (!ok) return
    cancelUnder(path)
    try {
      await window.heft.trash(path)
    } catch (e) {
      fail('Não foi possível excluir', e)
      return
    }
    d.tabs.removeUnder(path)
    await d.reloadTree()
  }, [])

  const reveal = useCallback(async (path: string) => {
    try {
      await window.heft.revealInFinder(path)
    } catch (e) {
      fail('Não foi possível mostrar no Finder', e)
    }
  }, [])

  const openLink = useCallback(async (target: string) => {
    const d = ref.current
    const raw = target.trim().replace(/\.heft\.json$/i, '').replace(/\.(md|markdown)$/i, '')
    if (!raw) return
    const lower = raw.toLowerCase()
    const files = sketchList(d.rawTree)
    const hit =
      files.find((p) => p.slice(0, -fileExt(p).length).toLowerCase() === lower) ??
      files.find((p) => titleFromPath(p).toLowerCase() === lower)
    if (hit) {
      d.reveal(dirname(hit))
      d.tabs.open(hit)
      d.setSelected(hit)
      return
    }
    // não existe: cria na raiz (ou no caminho relativo indicado)
    const parts = raw.split('/').map(sanitizeName).filter(Boolean)
    const name = parts.pop()
    if (!name) return
    const dir = parts.join('/')
    const taken = allPathsLower(d.rawTree)
    try {
      for (let i = 1; i <= parts.length; i++) {
        const sub = parts.slice(0, i).join('/')
        if (!taken.has(sub.toLowerCase())) await window.heft.createFolder(sub)
      }
      const path = joinPath(dir, name + HEFT_EXT)
      await window.heft.writeFile(path, serializeDocument(newDocument()), '')
      d.reveal(dir)
      d.tabs.open(path)
      d.setSelected(path)
      await d.reloadTree()
    } catch (e) {
      fail('Não foi possível criar o sketch do link', e)
    }
  }, [])

  return { createSketch, createFolder, renameNode, moveNode, trashNode, reveal, openLink }
}
