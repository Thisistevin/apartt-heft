import assert from 'node:assert/strict'
import { test } from 'node:test'
import { gate, type GateEnv } from './gate'

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1'
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.0 Safari/605.1.15'
const ANDROID = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/130 Mobile Safari/537.36'

const env = (patch: Partial<GateEnv>): GateEnv => ({
  userAgent: IPHONE,
  maxTouchPoints: 5,
  standalone: false,
  hostname: 'heft.exemplo.com',
  search: '',
  ...patch
})

test('iPhone instalado abre o app', () => {
  assert.equal(gate(env({ standalone: true })), 'app')
})

test('Safari no iPhone ensina a instalar', () => {
  assert.equal(gate(env({})), 'install')
})

test('iPad que se identifica como Mac conta como iOS', () => {
  assert.equal(gate(env({ userAgent: MAC, maxTouchPoints: 5 })), 'install')
  assert.equal(gate(env({ userAgent: MAC, maxTouchPoints: 5, standalone: true })), 'app')
})

test('computador vai para o desktop, mesmo com o PWA instalado', () => {
  assert.equal(gate(env({ userAgent: MAC, maxTouchPoints: 0 })), 'desktop')
  assert.equal(gate(env({ userAgent: MAC, maxTouchPoints: 0, standalone: true })), 'desktop')
  assert.equal(gate(env({ userAgent: ANDROID, standalone: true })), 'desktop')
})

test('?dev só libera o app em localhost', () => {
  const desktop = { userAgent: MAC, maxTouchPoints: 0, search: '?dev&fake' }
  assert.equal(gate(env({ ...desktop, hostname: 'localhost' })), 'app')
  assert.equal(gate(env({ ...desktop, hostname: '127.0.0.1' })), 'app')
  assert.equal(gate(env(desktop)), 'desktop')
  assert.equal(gate(env({ ...desktop, hostname: 'localhost.exemplo.com' })), 'desktop')
  assert.equal(gate(env({ ...desktop, hostname: 'localhost', search: '?device=1' })), 'desktop')
})
