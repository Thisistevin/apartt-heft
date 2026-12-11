import { useCallback, useEffect, useState } from 'react'
import type { Theme } from '../editors/types'
import { KEYS } from './storage'

function systemTheme(): Theme {
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
}

function storedTheme(): Theme | null {
  try {
    const v = localStorage.getItem(KEYS.theme)
    return v === 'light' || v === 'dark' ? v : null
  } catch {
    return null
  }
}

function applyTheme(t: Theme): void {
  document.documentElement.dataset.theme = t
  document.documentElement.style.colorScheme = t
}

// aplica já na avaliação do módulo para evitar flash de tema errado
applyTheme(storedTheme() ?? systemTheme())

export function useTheme(): { theme: Theme; toggle: () => void } {
  const [theme, setTheme] = useState<Theme>(() => storedTheme() ?? systemTheme())

  useEffect(() => applyTheme(theme), [theme])

  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = (): void => {
      if (!storedTheme()) setTheme(systemTheme())
    }
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  const toggle = useCallback(() => {
    const next: Theme = theme === 'dark' ? 'light' : 'dark'
    try {
      localStorage.setItem(KEYS.theme, next)
    } catch {
      /* ignora */
    }
    setTheme(next)
  }, [theme])

  return { theme, toggle }
}
