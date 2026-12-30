// Build do PWA do iPhone (independente do electron-vite). Saída em out/mobile.
import { createHash } from 'node:crypto'
import { createReadStream, existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

/** Fontes do app de desktop: vão junto na build sem existir duas vezes no git. */
const FONTS_DIR = resolve('src/renderer/public/fonts')
const PUBLIC_DIR = resolve('src/mobile/public')
/** Único endereço extra liberado em desenvolvimento (scripts/mock-github.mjs). */
const DEV_MOCK = 'http://localhost:8787'

/** Chunks que não entram no cache offline: idiomas de código, diagramas e traduções não usadas. */
const SKIP_OFFLINE =
  /@codemirror\/(lang-|legacy-modes)|mermaid|cytoscape|katex|\/locales\/(?!pt-BR)|subset-(worker|shared)/

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (name.startsWith('.')) return []
    return statSync(path).isDirectory() ? walk(path) : [path]
  })
}

const posix = (path: string): string => path.split(sep).join('/')

/** Serve /fonts em desenvolvimento e copia os arquivos para out/mobile/fonts na build. */
function sharedFonts(): Plugin {
  return {
    name: 'heft-fonts',
    configureServer(server) {
      server.middlewares.use('/fonts', (req, res, next) => {
        const path = resolve(FONTS_DIR, '.' + decodeURIComponent((req.url ?? '').split('?')[0]))
        if (!path.startsWith(FONTS_DIR + sep) || !existsSync(path) || !statSync(path).isFile()) return next()
        res.setHeader('Content-Type', 'font/woff2')
        createReadStream(path).pipe(res)
      })
    },
    generateBundle(_options, bundle) {
      // o CSS compartilhado usa url("/fonts/…"); no PWA o caminho precisa ser relativo
      for (const file of Object.values(bundle)) {
        if (file.type === 'asset' && file.fileName.endsWith('.css')) {
          file.source = String(file.source).replace(/url\((["']?)\/fonts\//g, 'url($1../fonts/')
        }
      }
      for (const path of walk(FONTS_DIR)) {
        this.emitFile({ type: 'asset', fileName: 'fonts/' + posix(relative(FONTS_DIR, path)), source: readFileSync(path) })
      }
    }
  }
}

/** A CSP muda entre desenvolvimento (HMR e mock local) e produção. */
function csp(dev: boolean): Plugin {
  const policy = [
    "default-src 'self'",
    // o preâmbulo do React Refresh é um script inline, só em desenvolvimento
    `script-src 'self'${dev ? " 'unsafe-inline'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    `connect-src 'self' https://api.github.com${dev ? ` ${DEV_MOCK} ws://localhost:* ws://127.0.0.1:*` : ''}`,
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    "worker-src 'self' blob:",
    "frame-src 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'none'"
  ].join('; ')
  return {
    name: 'heft-csp',
    transformIndexHtml: {
      order: 'pre',
      handler: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: policy }, injectTo: 'head-prepend' }]
    }
  }
}

/** Service worker com a lista do que guardar para abrir offline. */
function serviceWorker(): Plugin {
  return {
    name: 'heft-sw',
    apply: 'build',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const files = new Set<string>()
      const hash = createHash('sha256')
      const visit = (name: string): void => {
        const chunk = bundle[name]
        if (!chunk || files.has(name)) return
        files.add(name)
        if (chunk.type !== 'chunk') return
        for (const css of chunk.viteMetadata?.importedCss ?? []) files.add(css)
        for (const asset of chunk.viteMetadata?.importedAssets ?? []) files.add(asset)
        chunk.imports.forEach(visit)
        for (const dynamic of chunk.dynamicImports) {
          const target = bundle[dynamic]
          if (target?.type !== 'chunk') continue
          const ids = target.facadeModuleId ? [target.facadeModuleId] : target.moduleIds
          if (ids.length && ids.every((id) => SKIP_OFFLINE.test(posix(id)))) continue
          visit(dynamic)
        }
      }
      for (const file of Object.values(bundle)) {
        if (file.type === 'chunk' && file.isEntry) visit(file.fileName)
        else if (file.type === 'asset' && /^(fonts\/|index\.html$)|\.css$/.test(file.fileName)) files.add(file.fileName)
      }
      for (const path of walk(PUBLIC_DIR)) files.add(posix(relative(PUBLIC_DIR, path)))
      const list = [...files].sort()
      let bytes = 0
      for (const name of list) {
        const item = bundle[name]
        const content = !item ? readFileSync(join(PUBLIC_DIR, name)) : item.type === 'chunk' ? item.code : item.source
        bytes += Buffer.byteLength(content)
        hash.update(name).update(content)
      }
      const source = readFileSync(resolve('src/mobile/sw.js'), 'utf8')
        .replace('__VERSION__', hash.digest('hex').slice(0, 12))
        .replace('__FILES__', JSON.stringify(list))
      this.emitFile({ type: 'asset', fileName: 'sw.js', source })
      this.info(`offline: ${list.length} arquivos, ${(bytes / 1024 / 1024).toFixed(1)} MB`)
    }
  }
}

export default defineConfig(({ command }) => ({
  root: 'src/mobile',
  publicDir: PUBLIC_DIR,
  base: './',
  resolve: {
    alias: {
      '@renderer': resolve('src/renderer/src'),
      '@shared': resolve('src/shared')
    }
  },
  define: {
    'process.env.IS_PREACT': JSON.stringify('false'),
    // o mock só existe em desenvolvimento
    ...(command === 'build' ? { 'import.meta.env.VITE_GITHUB_API': 'undefined' } : {})
  },
  plugins: [react(), csp(command === 'serve'), sharedFonts(), serviceWorker()],
  server: { fs: { allow: [resolve('.')] } },
  build: {
    outDir: resolve('out/mobile'),
    emptyOutDir: true,
    modulePreload: { polyfill: false },
    chunkSizeWarningLimit: 3000
  }
}))
