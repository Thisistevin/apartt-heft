import { createServer } from 'node:http'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const source = fileURLToPath(new URL('../tests/support/fakeGithub.ts', import.meta.url))
const origin = 'http://localhost:8787'
let fixtureModule

async function loadFixture() {
  fixtureModule ??= build({
    entryPoints: [source],
    bundle: true,
    write: false,
    platform: 'node',
    format: 'esm',
    tsconfigRaw: {}
  }).then(({ outputFiles }) => import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].contents).toString('base64')}`))
  return fixtureModule
}

export async function createMockGithubHandler() {
  const { createExampleGithub } = await loadFixture()
  const fake = createExampleGithub()

  return async (request, response) => {
    response.setHeader('Access-Control-Allow-Origin', '*')
    response.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, OPTIONS')
    response.setHeader('Access-Control-Allow-Headers', 'Accept, Authorization, Cache-Control, Content-Type, Pragma, X-GitHub-Api-Version')
    response.setHeader('Access-Control-Expose-Headers', 'Link, X-RateLimit-Remaining')
    if (request.method === 'OPTIONS') {
      response.writeHead(204).end()
      return
    }

    try {
      const headers = new Headers()
      for (const [name, value] of Object.entries(request.headers)) {
        if (value !== undefined) headers.set(name, Array.isArray(value) ? value.join(', ') : value)
      }
      const chunks = []
      for await (const chunk of request) chunks.push(Buffer.from(chunk))
      const result = await fake.fetch(origin + request.url, {
        method: request.method,
        headers,
        body: chunks.length ? Buffer.concat(chunks) : undefined
      })
      response.writeHead(result.status, Object.fromEntries(result.headers))
      response.end(Buffer.from(await result.arrayBuffer()))
    } catch {
      if (!response.headersSent) response.writeHead(400, { 'Content-Type': 'application/json' })
      response.end(JSON.stringify({ message: 'Requisição inválida.' }))
    }
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const serve = await createMockGithubHandler()
  const server = createServer(serve)
  server.on('error', (error) => {
    console.error(`Mock do GitHub indisponível (${error.code ?? 'erro de servidor'}).`)
    process.exitCode = 1
  })
  server.listen(8787, 'localhost', () => console.log(`Mock do GitHub em ${origin} (heft/vault).`))
}
