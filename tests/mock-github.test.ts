import assert from 'node:assert/strict'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { test } from 'node:test'
import { pathToFileURL } from 'node:url'

test('adaptador HTTP em memória oferece CORS, vault de exemplo e POST /__edit', async () => {
  const module = pathToFileURL(join(process.cwd(), 'scripts/mock-github.mjs')).href
  const { createMockGithubHandler } = await import(module)
  const handler = await createMockGithubHandler()

  async function call(path: string, method = 'GET', body?: unknown) {
    const stream = Readable.from(body === undefined ? [] : [JSON.stringify(body)])
    const request = Object.assign(stream, { url: path, method, headers: { authorization: 'Bearer fake-fixture' } })
    const headers = new Headers()
    let status = 0
    let output = ''
    const response = {
      headersSent: false,
      setHeader(name: string, value: string) { headers.set(name, value) },
      writeHead(code: number, extra: Record<string, string> = {}) {
        status = code
        this.headersSent = true
        for (const [name, value] of Object.entries(extra)) headers.set(name, value)
        return this
      },
      end(text?: Buffer | string) {
        output = text?.toString() ?? ''
      }
    }
    await handler(request, response)
    return { status, headers, data: output ? JSON.parse(output) : undefined }
  }

  const cors = await call('/user', 'OPTIONS')
  assert.equal(cors.status, 204)
  assert.equal(cors.headers.get('Access-Control-Allow-Origin'), '*')
  assert.match(cors.headers.get('Access-Control-Allow-Headers') ?? '', /Authorization/)
  assert.equal((await call('/user')).data.login, 'heft-teste')
  const root = '/repos/heft/vault/git'
  const head = (await call(`${root}/ref/heads/main`)).data.object.sha
  const tree = (await call(`${root}/commits/${head}`)).data.tree.sha
  const files = (await call(`${root}/trees/${tree}?recursive=1`)).data.tree as Array<{ path: string; sha: string }>
  const drawing = files.find(({ path }) => path.endsWith('.heft.json'))
  assert.ok(files.some(({ path }) => path.endsWith('.md')))
  assert.ok(drawing)
  const blob = (await call(`${root}/blobs/${drawing.sha}`)).data.content
  const document = JSON.parse(Buffer.from(blob, 'base64').toString('utf8'))
  assert.equal(document.boards.projeto.lists.length, 3)
  assert.ok(document.canvas.elements.some((element: { type: string; containerId: string | null }) =>
    element.type === 'text' && element.containerId === 'retangulo'))
  assert.equal((await call('/__edit', 'POST', { path: 'Boas-vindas.md', text: 'Edição remota' })).status, 200)
  assert.notEqual((await call(`${root}/ref/heads/main`)).data.object.sha, head)
})
