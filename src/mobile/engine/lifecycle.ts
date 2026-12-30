export function enableAutoSync(sync: () => void): { written(): void; cancel(): void } {
  let timer: ReturnType<typeof setTimeout> | undefined
  const cancel = () => clearTimeout(timer)
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', sync)
  if (typeof window !== 'undefined') {
    window.addEventListener('pagehide', sync)
    window.addEventListener('online', sync)
  }
  return {
    written() {
      cancel()
      timer = setTimeout(sync, 20_000)
    },
    cancel
  }
}
