// Importe primeiro: define window.EXCALIDRAW_ASSET_PATH antes do Excalidraw.
import './assetPath'
import { useCallback, useEffect, useMemo, useRef } from 'react'
import { Excalidraw, MainMenu, hashElementsVersion } from '@excalidraw/excalidraw'
import '@excalidraw/excalidraw/index.css'
import type { ExcalidrawInitialDataState } from '@excalidraw/excalidraw/types'
import type { CanvasData } from '@shared/types'
import type { Theme } from '../types'
import { parseCanvasLink } from './wikilinks'

/** Subconjunto do appState que vale a pena persistir. */
const APP_STATE_KEYS = [
  'viewBackgroundColor',
  'gridSize',
  'gridModeEnabled',
  'scrollX',
  'scrollY',
  'zoom',
  'currentItemStrokeColor',
  'currentItemBackgroundColor',
  'currentItemFillStyle',
  'currentItemStrokeWidth',
  'currentItemStrokeStyle',
  'currentItemRoughness',
  'currentItemOpacity',
  'currentItemFontFamily',
  'currentItemFontSize',
  'currentItemTextAlign',
  'currentItemStartArrowhead',
  'currentItemEndArrowhead',
  'currentItemRoundness'
] as const

const SAVE_DEBOUNCE_MS = 300

type AnyRecord = Record<string, unknown>
interface SceneElement {
  id: string
  isDeleted?: boolean
  type?: string
  fileId?: string | null
}

function pickAppState(appState: unknown): AnyRecord {
  const src = appState as AnyRecord
  const out: AnyRecord = {}
  for (const k of APP_STATE_KEYS) if (src[k] !== undefined) out[k] = src[k]
  return out
}

interface Props {
  canvas: CanvasData
  theme: Theme
  onChange: (canvas: CanvasData) => void
  onOpenLink: (target: string) => void
}

export default function CanvasView({ canvas, theme, onChange, onOpenLink }: Props): React.JSX.Element {
  const onChangeRef = useRef(onChange)
  const onOpenLinkRef = useRef(onOpenLink)
  onChangeRef.current = onChange
  onOpenLinkRef.current = onOpenLink

  // O Excalidraw é "não controlado": só lê o documento na montagem. O shell remonta
  // o editor ao trocar de aba/modo, então não há ressincronização aqui (evita loops).
  const initialData = useMemo<ExcalidrawInitialDataState>(() => {
    const { collaborators: _c, ...appState } = (canvas.appState ?? {}) as AnyRecord
    void _c
    return {
      elements: structuredClone(canvas.elements ?? []),
      appState,
      files: { ...(canvas.files ?? {}) }
    } as unknown as ExcalidrawInitialDataState
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const baseline = useRef<string | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const pending = useRef<{ elements: readonly SceneElement[]; appState: unknown; files: AnyRecord } | null>(null)

  const flush = useCallback(() => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = null
    const p = pending.current
    pending.current = null
    if (!p) return
    const elements = p.elements.filter((e) => !e.isDeleted)
    const used = new Set<string>()
    for (const e of elements) if (e.type === 'image' && e.fileId) used.add(e.fileId)
    const files: AnyRecord = {}
    for (const id of used) if (p.files[id]) files[id] = p.files[id]
    onChangeRef.current({
      elements: structuredClone(elements) as unknown[],
      appState: pickAppState(p.appState),
      files
    })
  }, [])

  // Ao desmontar (troca de vista/aba) grava o que ainda estava pendente.
  useEffect(() => () => flush(), [flush])

  const handleChange = useCallback(
    (elements: readonly SceneElement[], appState: unknown, files: unknown) => {
      const f = files as AnyRecord
      const sig = [
        hashElementsVersion(elements as never),
        elements.length,
        Object.keys(f).sort().join(','),
        JSON.stringify(pickAppState(appState))
      ].join('|')
      // A primeira chamada é o estado recém-carregado (pode estar normalizado pelo Excalidraw):
      // vira a linha de base e não é gravada.
      if (baseline.current === null) {
        baseline.current = sig
        return
      }
      if (sig === baseline.current) return
      baseline.current = sig
      pending.current = { elements, appState, files: f }
      if (timer.current) clearTimeout(timer.current)
      timer.current = setTimeout(flush, SAVE_DEBOUNCE_MS)
    },
    [flush]
  )

  const handleLinkOpen = useCallback(
    (element: { link?: string | null }, event: { preventDefault: () => void }) => {
      const link = element.link ?? ''
      const target = parseCanvasLink(link)
      if (target) {
        event.preventDefault()
        onOpenLinkRef.current(target)
        return
      }
      if (/^https?:\/\//i.test(link)) {
        event.preventDefault()
        void window.heft.openExternal(link)
      }
    },
    []
  )

  return (
    <div className="hv-canvas">
      <Excalidraw
        initialData={initialData}
        theme={theme}
        langCode="pt-BR"
        onChange={handleChange as never}
        onLinkOpen={handleLinkOpen as never}
        aiEnabled={false}
        UIOptions={{
          canvasActions: {
            export: false,
            loadScene: false,
            saveToActiveFile: false,
            toggleTheme: false,
            saveAsImage: true,
            clearCanvas: true,
            changeViewBackgroundColor: true
          }
        }}
      >
        <MainMenu>
          <MainMenu.DefaultItems.SaveAsImage />
          <MainMenu.DefaultItems.SearchMenu />
          <MainMenu.DefaultItems.Help />
          <MainMenu.DefaultItems.ClearCanvas />
          <MainMenu.Separator />
          <MainMenu.DefaultItems.ChangeCanvasBackground />
        </MainMenu>
      </Excalidraw>
    </div>
  )
}
