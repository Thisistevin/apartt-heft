import { spawn } from 'node:child_process'
import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const root = fileURLToPath(new URL('../', import.meta.url))
// `node scripts/test.mjs mobile` roda só os arquivos com "mobile" no caminho.
const filters = process.argv.slice(2)
const output = await mkdtemp(join(tmpdir(), 'heft-test-'))

try {
  const found = await Promise.all(['tests', 'src/mobile'].map(async (folder) =>
    (await readdir(join(root, folder), { recursive: true })).map((path) => join(folder, path))))
  const files = found.flat().filter((path) => path.endsWith('.test.ts'))
    .filter((path) => !filters.length || filters.some((filter) => path.includes(filter))).sort()
  if (!files.length) throw new Error('Nenhum arquivo de teste encontrado.')
  await build({
    absWorkingDir: root,
    entryPoints: files,
    outbase: root,
    outdir: output,
    outExtension: { '.js': '.mjs' },
    bundle: true,
    platform: 'node',
    format: 'esm',
    alias: { '@shared': './src/shared', '@renderer': './src/renderer/src' },
    tsconfigRaw: {}
  })
  const child = spawn(process.execPath, [
    '--test', '--test-timeout=80000', ...files.map((file) => join(output, file.replace(/\.ts$/, '.mjs')))
  ], { cwd: root, stdio: 'inherit' })
  const timer = setTimeout(() => child.kill('SIGKILL'), 90_000)
  try {
    process.exitCode = await new Promise((resolve, reject) => {
      child.once('error', reject)
      child.once('exit', (code) => resolve(code ?? 1))
    })
  } finally {
    clearTimeout(timer)
  }
} finally {
  await rm(output, { recursive: true, force: true })
}
