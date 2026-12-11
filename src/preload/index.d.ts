import type { HeftApi } from '../shared/types'

declare global {
  interface Window {
    heft: HeftApi
    EXCALIDRAW_ASSET_PATH?: string
  }
}
export {}
