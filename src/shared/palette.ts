// Paleta e fontes compartilhadas por todo o app (UI, canvas, board e markdown).
// As cores de elemento seguem o espírito do Excalidraw: traço sólido e
// preenchimento semitransparente, que funciona em fundo claro e escuro.

export type ColorKey =
  | 'gray'
  | 'red'
  | 'pink'
  | 'grape'
  | 'violet'
  | 'blue'
  | 'cyan'
  | 'teal'
  | 'green'
  | 'yellow'
  | 'orange'

export interface PaletteColor {
  key: ColorKey
  /** nome exibido na UI (pt-BR) */
  name: string
  /** cor sólida para traço, texto e bordas */
  base: string
}

export const PALETTE: PaletteColor[] = [
  { key: 'gray', name: 'Cinza', base: '#868e96' },
  { key: 'red', name: 'Vermelho', base: '#e03131' },
  { key: 'pink', name: 'Rosa', base: '#d6336c' },
  { key: 'grape', name: 'Uva', base: '#ae3ec9' },
  { key: 'violet', name: 'Violeta', base: '#7048e8' },
  { key: 'blue', name: 'Azul', base: '#1c7ed6' },
  { key: 'cyan', name: 'Ciano', base: '#1098ad' },
  { key: 'teal', name: 'Verde-água', base: '#0ca678' },
  { key: 'green', name: 'Verde', base: '#37b24d' },
  { key: 'yellow', name: 'Amarelo', base: '#f59f00' },
  { key: 'orange', name: 'Laranja', base: '#f76707' }
]

export const COLOR_KEYS = PALETTE.map((c) => c.key)

export function paletteColor(key: string | undefined | null): PaletteColor | undefined {
  return PALETTE.find((c) => c.key === key)
}

/** "#rrggbb" + alpha -> "rgba(r, g, b, a)" */
export function withAlpha(hex: string, alpha: number): string {
  const h = hex.replace('#', '')
  const n = parseInt(h.length === 3 ? h.split('').map((c) => c + c).join('') : h, 16)
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`
}

/** Preenchimento semitransparente (estilo Excalidraw) para fundos de elementos. */
export function fillColor(key: ColorKey, theme: 'light' | 'dark'): string {
  const c = paletteColor(key)
  if (!c) return 'transparent'
  return withAlpha(c.base, theme === 'dark' ? 0.26 : 0.16)
}

/** Cor de traço/texto para um elemento colorido. */
export function strokeColor(key: ColorKey): string {
  return paletteColor(key)?.base ?? 'currentColor'
}

// ---------- temas de accent da UI ----------

export type AccentKey = 'apartt' | 'violet' | 'blue' | 'teal' | 'green' | 'orange' | 'pink' | 'graphite'

export interface AccentTheme {
  key: AccentKey
  name: string
  /** accent no tema claro / escuro */
  light: string
  dark: string
}

export const ACCENTS: AccentTheme[] = [
  // Bege-marrom da marca Apartt (greige #7d7b6f, marrom #524b47, creme #dddbc7)
  { key: 'apartt', name: 'Apartt', light: '#7a6650', dark: '#cdbb9c' },
  { key: 'violet', name: 'Violeta', light: '#6965db', dark: '#a8a5ff' },
  { key: 'blue', name: 'Azul', light: '#1971c2', dark: '#74c0fc' },
  { key: 'teal', name: 'Verde-água', light: '#099268', dark: '#63e6be' },
  { key: 'green', name: 'Verde', light: '#2f9e44', dark: '#8ce99a' },
  { key: 'orange', name: 'Laranja', light: '#e8590c', dark: '#ffa94d' },
  { key: 'pink', name: 'Rosa', light: '#c2255c', dark: '#faa2c1' },
  { key: 'graphite', name: 'Grafite', light: '#1e1e1e', dark: '#e8e8e3' }
]

export const DEFAULT_ACCENT: AccentKey = 'apartt'

// ---------- fontes ----------

export type FontKey = 'hand' | 'sans' | 'mono'

export interface FontOption {
  key: FontKey
  name: string
  /** pilha CSS (as famílias estão em src/renderer/public/fonts) */
  css: string
  /** id da família no Excalidraw (FONT_FAMILY) para textos do canvas */
  excalidraw: number
}

export const FONTS: FontOption[] = [
  { key: 'hand', name: 'À mão', css: '"Excalifont", "Virgil", "Comic Shanns", cursive', excalidraw: 5 },
  {
    key: 'sans',
    name: 'Comum',
    css: '"Nunito", -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif',
    excalidraw: 6
  },
  {
    key: 'mono',
    name: 'Terminal',
    css: '"Comic Shanns", "Cascadia", ui-monospace, "SF Mono", Menlo, monospace',
    excalidraw: 8
  }
]

export const DEFAULT_FONT: FontKey = 'hand'

export function fontOption(key: string | undefined | null): FontOption {
  return FONTS.find((f) => f.key === key) ?? FONTS[0]
}
