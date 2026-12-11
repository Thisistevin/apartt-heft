import { useLayoutEffect, useRef } from 'react'
import rough from 'roughjs'

/** Seed numérico estável derivado de um id (evita tremer a cada render). */
export function seedFromId(id: string): number {
  let h = 2166136261
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return ((h >>> 0) % 2147483646) + 1
}

interface FrameProps {
  seed: string
  roughness?: number
  strokeWidth?: number
  bowing?: number
  /** raio dos cantos em px (o traço continua levemente à mão) */
  radius?: number
}

/** Retângulo de cantos arredondados como path com arcos (o roughjs converte os arcos em curvas). */
function roundedRectPath(x: number, y: number, w: number, h: number, radius: number): string {
  const r = Math.max(0, Math.min(radius, w / 2, h / 2))
  return [
    `M ${x + r} ${y}`,
    `L ${x + w - r} ${y}`,
    `A ${r} ${r} 0 0 1 ${x + w} ${y + r}`,
    `L ${x + w} ${y + h - r}`,
    `A ${r} ${r} 0 0 1 ${x + w - r} ${y + h}`,
    `L ${x + r} ${y + h}`,
    `A ${r} ${r} 0 0 1 ${x} ${y + h - r}`,
    `L ${x} ${y + r}`,
    `A ${r} ${r} 0 0 1 ${x + r} ${y}`,
    'Z'
  ].join(' ')
}

/**
 * Borda desenhada à mão: <svg> absoluto atrás do conteúdo, do tamanho do pai
 * (ResizeObserver). A cor vem de `color` no CSS (currentColor), então o tema
 * troca sem redesenhar. O pai precisa de `position: relative`.
 */
export function RoughFrame({
  seed,
  roughness = 1.1,
  strokeWidth = 1.6,
  bowing = 1,
  radius = 8
}: FrameProps): React.JSX.Element {
  const ref = useRef<SVGSVGElement>(null)
  useLayoutEffect(() => {
    const svg = ref.current
    const parent = svg?.parentElement
    if (!svg || !parent) return
    const numSeed = seedFromId(seed)
    let lastW = -1
    let lastH = -1
    const draw = (): void => {
      const w = Math.round(parent.offsetWidth)
      const h = Math.round(parent.offsetHeight)
      if (w === lastW && h === lastH) return
      lastW = w
      lastH = h
      svg.replaceChildren()
      if (w < 8 || h < 8) return
      svg.setAttribute('width', String(w))
      svg.setAttribute('height', String(h))
      svg.setAttribute('viewBox', `0 0 ${w} ${h}`)
      const rc = rough.svg(svg)
      svg.appendChild(
        rc.path(roundedRectPath(2, 2, w - 4, h - 4, radius), {
          seed: numSeed,
          roughness,
          bowing,
          strokeWidth,
          stroke: 'currentColor',
          fill: undefined
        })
      )
    }
    draw()
    const ro = new ResizeObserver(draw)
    ro.observe(parent)
    return () => ro.disconnect()
  }, [seed, roughness, strokeWidth, bowing, radius])
  return <svg ref={ref} className="hb-rough" aria-hidden="true" />
}

/** Caixinha de marcar desenhada à mão. */
export function RoughCheck({ seed, checked }: { seed: string; checked: boolean }): React.JSX.Element {
  const ref = useRef<SVGSVGElement>(null)
  useLayoutEffect(() => {
    const svg = ref.current
    if (!svg) return
    const s = seedFromId(seed)
    svg.replaceChildren()
    const rc = rough.svg(svg)
    svg.appendChild(
      rc.rectangle(2, 2, 16, 16, { seed: s, roughness: 1.3, strokeWidth: 1.5, stroke: 'currentColor' })
    )
    if (checked) {
      const o = { seed: s + 1, roughness: 1, strokeWidth: 2.2, stroke: 'currentColor' }
      svg.appendChild(rc.line(5, 10.5, 9, 14.5, o))
      svg.appendChild(rc.line(9, 14.5, 16, 4, o))
    }
  }, [seed, checked])
  return <svg ref={ref} className="hb-check-svg" width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" />
}
