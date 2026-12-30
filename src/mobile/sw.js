// Service worker do PWA: guarda o app e os editores para abrir offline. A build preenche a versão
// e a lista de arquivos. Só atende a mesma origem; api.github.com nunca passa por aqui.
// duas instalações na mesma origem (pastas diferentes) não apagam o cache uma da outra
const PREFIX = `heft-app-${self.registration.scope}-`
const CACHE = PREFIX + '__VERSION__'
const FILES = __FILES__

self.addEventListener('install', (event) => {
  // sem skipWaiting: a versão nova assume na próxima abertura do app
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(FILES.map((file) => new Request(file, { cache: 'reload' }))))
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith(PREFIX) && k !== CACHE).map((k) => caches.delete(k))))
  )
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin) return
  const page = request.mode === 'navigate'
  event.respondWith(
    caches
      .open(CACHE)
      .then((cache) => cache.match(page ? 'index.html' : request, { ignoreSearch: page, ignoreVary: true }))
      .then((hit) => hit ?? fetch(request))
  )
})
