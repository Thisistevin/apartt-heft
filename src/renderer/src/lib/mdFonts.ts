import type { FontKey } from '@shared/palette'
import { loadJson, saveJson } from './storage'

// Fonte por arquivo .md puro. O .md é gravado como texto puro, então a escolha fica nas
// preferências do app (localStorage), por vault + caminho. Não vai junto no sync do GitHub.
const KEY = 'heft.mdFonts'

type Map = Record<string, FontKey>

const keyOf = (root: string, path: string): string => `${root}::${path}`

export function getMdFont(root: string, path: string): FontKey | undefined {
  return loadJson<Map>(KEY, {})[keyOf(root, path)]
}

export function setMdFont(root: string, path: string, font: FontKey | undefined): void {
  const all = loadJson<Map>(KEY, {})
  if (font) all[keyOf(root, path)] = font
  else delete all[keyOf(root, path)]
  saveJson(KEY, all)
}

/** Renomear/mover arquivo ou pasta: leva junto a fonte dos .md afetados. */
export function remapMdFonts(root: string, from: string, to: string): void {
  const all = loadJson<Map>(KEY, {})
  const prefix = keyOf(root, from)
  let changed = false
  for (const k of Object.keys(all)) {
    if (k === prefix || k.startsWith(prefix + '/')) {
      all[keyOf(root, to) + k.slice(prefix.length)] = all[k]
      delete all[k]
      changed = true
    }
  }
  if (changed) saveJson(KEY, all)
}
