// O teclado do iOS não encolhe a página: acompanhamos a área realmente visível.
import { useEffect } from 'react'

export function useVisualViewport(): void {
  useEffect(() => {
    const vv = window.visualViewport
    if (!vv) return
    const root = document.documentElement
    const update = (): void => {
      // com zoom de pinça a área visível encolhe sem haver teclado: não mexe no layout
      if (vv.scale > 1.01) return
      root.style.setProperty('--vv-height', `${vv.height}px`)
      root.style.setProperty('--vv-top', `${vv.offsetTop}px`)
      root.classList.toggle('keyboard', window.innerHeight - vv.height > 120)
    }
    update()
    vv.addEventListener('resize', update)
    vv.addEventListener('scroll', update)
    return () => {
      vv.removeEventListener('resize', update)
      vv.removeEventListener('scroll', update)
    }
  }, [])
}
