import { HighlightStyle, syntaxHighlighting } from '@codemirror/language'
import type { Extension } from '@codemirror/state'
import { EditorView } from '@codemirror/view'
import { tags as t } from '@lezer/highlight'
import { FONTS, PALETTE, fillColor, fontOption, strokeColor, withAlpha, type FontKey } from '@shared/palette'
import type { Theme } from '../types'

interface Palette {
  bg: string
  fg: string
  muted: string
  border: string
  accent: string
  danger: string
  keyword: string
  string: string
  number: string
  comment: string
  fn: string
  type: string
  prop: string
}

// Fallbacks usados só se o shell não definir as variáveis CSS globais.
const LIGHT: Palette = {
  bg: '#ffffff',
  fg: '#1f2328',
  muted: '#7a828c',
  border: '#d6dae0',
  accent: '#4263eb',
  danger: '#e03131',
  keyword: '#8250df',
  string: '#0a7a3d',
  number: '#b35900',
  comment: '#8b949e',
  fn: '#0b61c4',
  type: '#9a6700',
  prop: '#116b8a'
}
const DARK: Palette = {
  bg: '#1b1d20',
  fg: '#e6e8eb',
  muted: '#8e96a0',
  border: '#3a3f46',
  accent: '#8ea2ff',
  danger: '#ff8787',
  keyword: '#c297ff',
  string: '#7ee2a0',
  number: '#ffb870',
  comment: '#7d8590',
  fn: '#79b8ff',
  type: '#e3b341',
  prop: '#6fd3ee'
}

function highlight(p: Palette): HighlightStyle {
  // Só tags de linguagens de programação: o estilo do Markdown em si vem do live preview.
  return HighlightStyle.define([
    { tag: [t.keyword, t.operatorKeyword, t.modifier, t.controlKeyword, t.definitionKeyword], color: p.keyword },
    { tag: [t.string, t.special(t.string), t.regexp], color: p.string },
    { tag: [t.number, t.bool, t.null, t.atom], color: p.number },
    { tag: [t.comment, t.lineComment, t.blockComment], color: p.comment, fontStyle: 'italic' },
    { tag: [t.function(t.variableName), t.function(t.propertyName)], color: p.fn },
    { tag: [t.typeName, t.className, t.namespace, t.tagName], color: p.type },
    { tag: [t.propertyName, t.attributeName], color: p.prop },
    { tag: [t.operator, t.punctuation, t.angleBracket], color: p.muted }
  ])
}

type Rules = Record<string, Record<string, string>>

/** Classes de cor (trecho e bloco) e de fonte; o preenchimento tem alpha próprio por tema. */
function richRules(theme: Theme): Rules {
  const rules: Rules = {}
  for (const c of PALETTE) {
    const fill = fillColor(c.key, theme)
    const stroke = strokeColor(c.key)
    rules[`.cm-hc-${c.key}`] = {
      backgroundColor: fill,
      color: `color-mix(in srgb, ${stroke} 45%, var(--md-fg))`,
      textDecorationLine: 'underline',
      textDecorationColor: withAlpha(stroke, 0.75),
      textDecorationThickness: '1.5px',
      textUnderlineOffset: '3px'
    }
    rules[`.cm-hb-${c.key}`] = { backgroundColor: fill, borderLeftColor: stroke }
    rules[`.cm-hb-btn-${c.key}`] = { background: stroke, borderColor: stroke, opacity: '0.9' }
  }
  for (const f of FONTS) rules[`.cm-hf-${f.key}`] = { fontFamily: f.css }
  return rules
}

/** Fonte base do documento (corpo e títulos); reconfigurável sem recriar o editor. */
export function fontExtension(font: FontKey): Extension {
  return EditorView.theme({ '&': { '--md-font': fontOption(font).css } })
}

export function themeExtension(theme: Theme): Extension {
  const dark = theme === 'dark'
  const p = dark ? DARK : LIGHT
  return [
    EditorView.theme(
      {
        '&': {
          '--md-bg': `var(--bg, ${p.bg})`,
          '--md-fg': `var(--fg, ${p.fg})`,
          '--md-muted': `var(--fg-muted, ${p.muted})`,
          '--md-border': `var(--border, ${p.border})`,
          '--md-accent': `var(--accent, ${p.accent})`,
          '--md-danger': `var(--danger, ${p.danger})`,
          '--md-code-bg': dark ? 'rgba(255,255,255,0.07)' : 'rgba(31,35,40,0.06)',
          color: 'var(--md-fg)',
          backgroundColor: 'transparent'
        },
        '.cm-content': { caretColor: 'var(--md-fg)' },
        '.cm-cursor, .cm-dropCursor': { borderLeftColor: 'var(--md-fg)', borderLeftWidth: '2px' },
        '.cm-selectionBackground': {
          backgroundColor: dark ? 'rgba(142,162,255,0.32)' : 'rgba(66,99,235,0.22)'
        },
        '&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground': {
          backgroundColor: dark ? 'rgba(142,162,255,0.42)' : 'rgba(66,99,235,0.30)'
        },
        '.cm-content ::selection': { backgroundColor: 'transparent' },
        '.cm-placeholder': { color: 'var(--md-muted)' },
        '.cm-tooltip': {
          backgroundColor: 'var(--bg-elev, var(--md-bg))',
          color: 'var(--md-fg)',
          border: '1px solid var(--md-border)',
          borderRadius: '8px',
          boxShadow: 'var(--shadow, 0 6px 24px rgba(0,0,0,0.18))',
          overflow: 'hidden'
        },
        '.cm-tooltip.cm-tooltip-autocomplete > ul': { fontFamily: 'var(--font-ui, system-ui, sans-serif)' },
        '.cm-tooltip-autocomplete > ul > li[aria-selected]': {
          backgroundColor: 'var(--md-accent)',
          color: 'var(--accent-fg, #fff)'
        },
        '.cm-panels': {
          backgroundColor: 'var(--bg-elev, var(--md-bg))',
          color: 'var(--md-fg)',
          borderColor: 'var(--md-border)'
        },
        '.cm-panels input, .cm-panels button': { fontFamily: 'var(--font-ui, system-ui, sans-serif)' },
        '.cm-searchMatch': { backgroundColor: dark ? 'rgba(255,212,59,0.28)' : 'rgba(255,212,59,0.45)' },
        '.cm-searchMatch.cm-searchMatch-selected': {
          backgroundColor: dark ? 'rgba(255,169,59,0.5)' : 'rgba(255,169,59,0.6)'
        }
      },
      { dark }
    ),
    EditorView.theme(richRules(theme), { dark }),
    syntaxHighlighting(highlight(p))
  ]
}
