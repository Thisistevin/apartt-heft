/** Paleta fixa de etiquetas (tons do Excalidraw). Os cartões guardam o hex. */
export const LABEL_COLORS: { color: string; name: string }[] = [
  { color: '#e03131', name: 'Vermelho' },
  { color: '#e8590c', name: 'Laranja' },
  { color: '#f08c00', name: 'Amarelo' },
  { color: '#2f9e44', name: 'Verde' },
  { color: '#1971c2', name: 'Azul' },
  { color: '#6741d9', name: 'Roxo' }
]

export function labelName(color: string): string {
  return LABEL_COLORS.find((l) => l.color.toLowerCase() === color.toLowerCase())?.name ?? color
}
