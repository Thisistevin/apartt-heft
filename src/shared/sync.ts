// Regras de sync compartilhadas entre o app de desktop (git) e o PWA (API do GitHub).
// Só funções puras: nada de rede, disco ou DOM aqui.
import { fileExt, isHeftFile } from './types'

/** Aparelho que envia alterações. O nome é escolhido pelo usuário e fica visível no GitHub. */
export interface Device {
  id: string
  name: string
}

/** O que fazer com um arquivo que mudou aqui e no GitHub. */
export type ConflictChoice = 'mine' | 'theirs' | 'both'

export interface ConflictInfo {
  path: string
  /** blob do lado remoto que o usuário viu; `null` = apagado no GitHub */
  remoteSha: string | null
  /** apagado aqui */
  localDeleted: boolean
  /** aparelho que enviou a versão do GitHub; ausente = origem desconhecida */
  remoteDevice?: string
  /** data ISO do commit remoto */
  remoteAt?: string
}

/** Escolha do usuário. Só vale enquanto o lado remoto ainda for `remoteSha`; se mudou, pergunta de novo. */
export interface ConflictResolution {
  path: string
  choice: ConflictChoice
  remoteSha: string | null
}

export type SyncDecision = 'same' | 'pull' | 'push' | 'converged' | 'conflict'

/** Comparação de três vias por identificador de conteúdo (`null` = o arquivo não existe naquele lado). */
export function decide(base: string | null, local: string | null, remote: string | null): SyncDecision {
  if (local === remote) return local === base ? 'same' : 'converged'
  if (local === base) return 'pull'
  if (remote === base) return 'push'
  return 'conflict'
}

/** Mesmo conteúdo para o usuário: em `.heft.json`, ignora `updatedAt`, que muda a cada gravação. */
export function sameContent(path: string, a: string, b: string): boolean {
  if (a === b) return true
  if (!isHeftFile(path)) return false
  try {
    const strip = (raw: string): string => JSON.stringify({ ...JSON.parse(raw), updatedAt: '' })
    return strip(a) === strip(b)
  } catch {
    return false
  }
}

/** Nome em uma linha, sem caracteres de controle, no máximo 40 caracteres. */
export function cleanDeviceName(name: string, fallback: string): string {
  const clean = name.replace(/[\p{Cc}\p{Cf}]+/gu, ' ').replace(/\s+/g, ' ').trim()
  return [...clean].slice(0, 40).join('').trim() || fallback
}

export function commitMessage(device: Device, at = new Date()): string {
  const name = cleanDeviceName(device.name, 'Heft')
  return `Heft sync (${name}): ${at.toISOString()}\n\nHeft-Device: ${name}\nHeft-Device-Id: ${device.id}\n`
}

export function deviceFromMessage(message: string): string | undefined {
  const found = /^Heft-Device:[ \t]*(.+)$/m.exec(message)?.[1]
  return found ? cleanDeviceName(found, '') || undefined : undefined
}

/** "pasta/Roteiro.heft.json" -> "pasta/Roteiro (iPhone, 30-12 14h32).heft.json", sem repetir um caminho existente. */
export function conflictCopyPath(path: string, deviceName: string, at: Date, exists: (path: string) => boolean): string {
  const ext = fileExt(path)
  const stem = ext ? path.slice(0, -ext.length) : path
  const two = (n: number): string => String(n).padStart(2, '0')
  const when = `${two(at.getDate())}-${two(at.getMonth() + 1)} ${two(at.getHours())}h${two(at.getMinutes())}`
  const name = cleanDeviceName(deviceName, 'cópia').replace(/[\\/:*?"<>|#[\]]/g, '-')
  for (let n = 1; ; n++) {
    const candidate = `${stem} (${name}, ${when}${n > 1 ? `, ${n}` : ''})${ext}`
    if (!exists(candidate)) return candidate
  }
}
