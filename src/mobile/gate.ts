// Porta de entrada: decide se este navegador abre o app, ensina a instalar ou manda para o desktop.

export type Gate = 'app' | 'install' | 'desktop'

export interface GateEnv {
  userAgent: string
  /** o iPad se apresenta como Mac: só o número de pontos de toque o distingue */
  maxTouchPoints: number
  /** aberto pelo ícone da Tela de Início */
  standalone: boolean
  hostname: string
  search: string
}

const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]']

export function isIos(userAgent: string, maxTouchPoints: number): boolean {
  if (/iPhone|iPad|iPod/.test(userAgent)) return true
  return /Macintosh/.test(userAgent) && maxTouchPoints > 1
}

export function gate(env: GateEnv): Gate {
  if (LOCAL_HOSTS.includes(env.hostname) && new URLSearchParams(env.search).has('dev')) return 'app'
  if (!isIos(env.userAgent, env.maxTouchPoints)) return 'desktop'
  return env.standalone ? 'app' : 'install'
}
