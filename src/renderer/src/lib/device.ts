import { cleanDeviceName, type Device } from '@shared/sync'
import { cryptoId } from '@shared/types'
import { KEYS, loadJson, saveJson } from './storage'

/** "Mac", ou "computador" nos outros sistemas: como a interface chama esta máquina. */
export const THIS_COMPUTER = window.heft.platform === 'darwin' ? 'Mac' : 'computador'

const DEFAULT_NAME = window.heft.platform === 'darwin' ? 'Mac' : 'Computador'

/** Este aparelho, como aparece no histórico do GitHub. */
export function currentDevice(): Device {
  let id = loadJson<string>(KEYS.deviceId, '')
  if (!id) {
    id = cryptoId()
    saveJson(KEYS.deviceId, id)
  }
  return { id, name: cleanDeviceName(loadJson<string>(KEYS.deviceName, ''), DEFAULT_NAME) }
}

/** Nome vazio volta ao padrão. */
export function setDeviceName(name: string): void {
  saveJson(KEYS.deviceName, cleanDeviceName(name, DEFAULT_NAME))
}
