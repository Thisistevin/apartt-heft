import { useCallback, useEffect, useState } from 'react'
import {
  ACCENTS,
  DEFAULT_ACCENT,
  DEFAULT_FONT,
  FONTS,
  fontOption,
  withAlpha,
  type AccentKey,
  type FontKey
} from '@shared/palette'
import type { Theme } from '../editors/types'
import { KEYS } from './storage'

/** Preferência de tema: fixo ou seguindo o sistema. */
export type ThemeMode = 'light' | 'dark' | 'system'

export interface Appearance {
  /** tema efetivo (resolvido a partir do modo) */
  theme: Theme
  mode: ThemeMode
  accent: AccentKey
  /** fonte padrão do app (UI e arquivos sem `font` próprio) */
  font: FontKey
  setMode: (m: ThemeMode) => void
  setAccent: (a: AccentKey) => void
  setFont: (f: FontKey) => void
  /** alterna claro/escuro (a partir do tema efetivo) */
  toggle: () => void
}

function systemTheme(): Theme {
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

function read(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

function write(key: string, value: string): void {
  try {
    localStorage.setItem(key, value)
  } catch {
    /* ignora */
  }
}

function storedMode(): ThemeMode {
  const v = read(KEYS.theme)
  return v === 'light' || v === 'dark' || v === 'system' ? v : 'system'
}

function storedAccent(): AccentKey {
  const v = read(KEYS.accent)
  return ACCENTS.some((a) => a.key === v) ? (v as AccentKey) : DEFAULT_ACCENT
}

function storedFont(): FontKey {
  const v = read(KEYS.font)
  return FONTS.some((f) => f.key === v) ? (v as FontKey) : DEFAULT_FONT
}

function resolve(mode: ThemeMode): Theme {
  return mode === 'system' ? systemTheme() : mode
}

/** Cor de texto legível sobre o accent (luminância relativa simples). */
function contrastOn(hex: string): string {
  const n = parseInt(hex.replace('#', ''), 16)
  const lin = (c: number): number => {
    const v = c / 255
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4)
  }
  const l = 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255)
  return l > 0.38 ? '#121212' : '#ffffff'
}

/** Aplica tema, accent e fonte no <html>. Idempotente. */
function apply(theme: Theme, accent: AccentKey, font: FontKey): void {
  const root = document.documentElement
  root.dataset.theme = theme
  root.style.colorScheme = theme
  const a = ACCENTS.find((x) => x.key === accent) ?? ACCENTS[0]
  const color = theme === 'dark' ? a.dark : a.light
  root.style.setProperty('--accent', color)
  root.style.setProperty('--accent-fg', contrastOn(color))
  root.style.setProperty('--accent-soft', withAlpha(color, 0.15))
  root.style.setProperty('--hf-select', withAlpha(color, 0.2))
  const f = fontOption(font)
  root.style.setProperty('--font-hand', f.css)
  // "À mão" mantém o texto corrido em sans do sistema; as outras fontes valem para toda a UI
  if (font === 'hand') root.style.removeProperty('--font-ui')
  else root.style.setProperty('--font-ui', f.css)
}

// aplica já na avaliação do módulo para evitar flash de tema/accent errado
apply(resolve(storedMode()), storedAccent(), storedFont())

export function useAppearance(): Appearance {
  const [mode, setModeState] = useState<ThemeMode>(storedMode)
  const [accent, setAccentState] = useState<AccentKey>(storedAccent)
  const [font, setFontState] = useState<FontKey>(storedFont)
  const [sys, setSys] = useState<Theme>(systemTheme)

  const theme: Theme = mode === 'system' ? sys : mode

  useEffect(() => apply(theme, accent, font), [theme, accent, font])

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = (): void => setSys(systemTheme())
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  const setMode = useCallback((m: ThemeMode) => {
    write(KEYS.theme, m)
    setModeState(m)
  }, [])
  const setAccent = useCallback((a: AccentKey) => {
    write(KEYS.accent, a)
    setAccentState(a)
  }, [])
  const setFont = useCallback((f: FontKey) => {
    write(KEYS.font, f)
    setFontState(f)
  }, [])
  const toggle = useCallback(() => setMode(theme === 'dark' ? 'light' : 'dark'), [theme, setMode])

  return { theme, mode, accent, font, setMode, setAccent, setFont, toggle }
}
