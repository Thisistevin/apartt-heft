// Preferências que ficam só neste aparelho (nunca entram no arquivo).
import { loadJson, saveJson } from '@renderer/lib/storage'
import { remapPath } from '@renderer/lib/paths'
import { remapMdFonts } from '@renderer/lib/mdFonts'
import type { ViewMode } from './doc'

const recentsKey = (nwo: string): string => `heft.m.recents.${nwo}`
const modesKey = (nwo: string): string => `heft.m.modes.${nwo}`
const MAX_RECENTS = 5

export const getRecents = (nwo: string): string[] => loadJson<string[]>(recentsKey(nwo), [])

export function addRecent(nwo: string, path: string): void {
  saveJson(recentsKey(nwo), [path, ...getRecents(nwo).filter((p) => p !== path)].slice(0, MAX_RECENTS))
}

export const getMode = (nwo: string, path: string): ViewMode | undefined =>
  loadJson<Record<string, ViewMode>>(modesKey(nwo), {})[path]

export function setMode(nwo: string, path: string, mode: ViewMode): void {
  saveJson(modesKey(nwo), { ...loadJson<Record<string, ViewMode>>(modesKey(nwo), {}), [path]: mode })
}

/** Ao sair da conta: os nomes dos arquivos (recentes, modo, fonte) também saem do aparelho. */
export function clearPrefs(): void {
  for (const key of Object.keys(localStorage)) {
    if (key.startsWith('heft.m.') || key === 'heft.mdFonts') localStorage.removeItem(key)
  }
}

/** Leva recentes, modo e fonte junto ao renomear ou mover; `to` ausente = excluído. */
export function remapPrefs(nwo: string, from: string, to?: string): void {
  const recents = getRecents(nwo).flatMap((p) => {
    if (p !== from) return [p]
    return to ? [to] : []
  })
  saveJson(recentsKey(nwo), recents)
  const modes = loadJson<Record<string, ViewMode>>(modesKey(nwo), {})
  const next = Object.fromEntries(
    Object.entries(modes).flatMap(([p, m]) => {
      const moved = remapPath(p, from, to ?? '')
      if (moved === null) return [[p, m]]
      return to ? [[moved, m]] : []
    })
  )
  saveJson(modesKey(nwo), next)
  if (to) remapMdFonts(nwo, from, to)
}
