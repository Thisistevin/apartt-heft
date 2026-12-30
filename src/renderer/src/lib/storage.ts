export const KEYS = {
  theme: 'heft.theme',
  accent: 'heft.accent',
  font: 'heft.font',
  recents: 'heft.recents',
  sidebarWidth: 'heft.sidebar.width',
  sidebarVisible: 'heft.sidebar.visible',
  deviceId: 'heft.device.id',
  deviceName: 'heft.device.name',
  autoSync: (root: string): string => `heft.autosync.${root}`,
  autoSyncOffered: (root: string): string => `heft.autosync.offered.${root}`,
  tabs: (root: string): string => `heft.tabs.${root}`,
  expanded: (root: string): string => `heft.expanded.${root}`
}

export function loadJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw == null ? fallback : (JSON.parse(raw) as T)
  } catch {
    return fallback
  }
}

export function saveJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* quota ou modo privado: ignora */
  }
}
