import { createRoot } from 'react-dom/client'
import type { HeftApi } from '@shared/types'
// aplica tema, destaque e fonte salvos antes do primeiro desenho
import '@renderer/lib/appearance'
import '@renderer/styles/fonts.css'
import '@renderer/styles/theme.css'
import './styles/mobile.css'
import { gate, type Gate } from './gate'
import { createEngine } from './engine'
import type { MobileEngine } from './engine/types'
import App from './App'
import GateScreen from './screens/GateScreen'

const params = new URLSearchParams(location.search)

// Os editores do desktop abrem links por `window.heft`; no navegador é uma aba nova.
;(window as unknown as { heft: Pick<HeftApi, 'openExternal'> }).heft = {
  openExternal: async (url) => void window.open(url, '_blank', 'noopener,noreferrer')
}

let kind: Gate = gate({
  userAgent: navigator.userAgent,
  maxTouchPoints: navigator.maxTouchPoints,
  standalone:
    (navigator as Navigator & { standalone?: boolean }).standalone === true ||
    window.matchMedia('(display-mode: standalone)').matches,
  hostname: location.hostname,
  search: location.search
})
// só em desenvolvimento: ver as telas do portão sem um iPhone
if (import.meta.env.DEV && params.get('gate')) kind = params.get('gate') as Gate

async function start(): Promise<void> {
  const root = createRoot(document.getElementById('root')!)
  if (kind !== 'app') {
    root.render(<GateScreen kind={kind} />)
    return
  }
  // o motor falso só existe no servidor de desenvolvimento (?dev&fake)
  const engine: MobileEngine =
    import.meta.env.DEV && params.has('fake')
      ? (await import('./dev/fakeEngine')).createFakeEngine(params.get('fake') ?? '')
      : // VITE_GITHUB_API aponta para o GitHub falso no desenvolvimento; a build de produção o ignora
        createEngine({ apiBase: import.meta.env.VITE_GITHUB_API })
  root.render(<App engine={engine} />)
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    void navigator.serviceWorker.register('./sw.js')
  }
}

void start()
