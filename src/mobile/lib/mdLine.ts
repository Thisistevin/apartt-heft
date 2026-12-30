// Prefixo de linha do Markdown para a barra de formatação: título, lista e tarefa.
export type LineKind = 'heading' | 'list' | 'task'

const PREFIX = /^([ \t]*(?:>[ \t]*)*)(#{1,6}[ \t]+|(?:[-*+]|\d+[.)])[ \t]+\[[ xX]\][ \t]+|(?:[-*+]|\d+[.)])[ \t]+)?/

/** Devolve o trecho a trocar no começo da linha (posições relativas à linha). */
export function toggleLinePrefix(line: string, kind: LineKind): { from: number; to: number; insert: string } {
  const [, lead = '', marker = ''] = PREFIX.exec(line) ?? []
  const level = /^#+/.exec(marker)?.[0].length ?? 0
  const task = /\[[ xX]\]/.test(marker)
  const list = !!marker && !level && !task
  let insert: string
  // título: sem título -> # -> ## -> ### -> sem título
  if (kind === 'heading') insert = level >= 3 ? '' : '#'.repeat(level + 1) + ' '
  else if (kind === 'list') insert = list ? '' : '- '
  else insert = task ? '' : '- [ ] '
  return { from: lead.length, to: lead.length + marker.length, insert }
}
