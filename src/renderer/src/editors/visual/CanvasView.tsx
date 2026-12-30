// Importe primeiro: define window.EXCALIDRAW_ASSET_PATH antes do Excalidraw.
import './assetPath'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CaptureUpdateAction, Excalidraw, MainMenu, hashElementsVersion, restoreElements } from '@excalidraw/excalidraw'
import '@excalidraw/excalidraw/index.css'
import type { ExcalidrawImperativeAPI, ExcalidrawInitialDataState } from '@excalidraw/excalidraw/types'
import { BOARD_LINK_PREFIX, cryptoId, newBoard } from '@shared/types'
import type { BoardData, CanvasData, HeftDocument } from '@shared/types'
import { fontOption } from '@shared/palette'
import type { FontKey } from '@shared/palette'
import type { Theme } from '../types'
import BoardNode from './BoardNode'
import { BoardEnvContext } from './boardStore'
import type { BoardEnv, BoardStore } from './boardStore'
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

/** Posição da tela: vai junto quando algo muda, mas sozinha não conta como alteração. */
const VIEW_KEYS = { scrollX: undefined, scrollY: undefined, zoom: undefined }

const SAVE_DEBOUNCE_MS = 300

type AnyRecord = Record<string, unknown>
interface SceneElement {
  id: string
  isDeleted?: boolean
  type?: string
  fileId?: string | null
  link?: string | null
  x?: number
  y?: number
  width?: number
  height?: number
}

/** Tamanho padrão do elemento que hospeda um board (em unidades de cena). */
const BOARD_W = 900
const BOARD_H = 420
const BOARD_GAP = 60
/** Raio do recorte do elemento = raio do board (CSS) */
const BOARD_RADIUS = 14

export function boardIdFromLink(link: string | null | undefined): string | null {
  return link && link.startsWith(BOARD_LINK_PREFIX) ? link.slice(BOARD_LINK_PREFIX.length) || null : null
}

function isBoardElement(e: SceneElement): boolean {
  return !e.isDeleted && e.type === 'embeddable' && boardIdFromLink(e.link) !== null
}

/** Ids dos boards cujo elemento ainda existe na cena. */
function liveBoardIds(elements: readonly SceneElement[]): Set<string> {
  const ids = new Set<string>()
  for (const e of elements) if (isBoardElement(e)) ids.add(boardIdFromLink(e.link)!)
  return ids
}

/** Só os boards com elemento vivo (a store em memória guarda os apagados para o desfazer). */
function pruneBoards(boards: Record<string, BoardData>, live: ReadonlySet<string>): Record<string, BoardData> {
  const out: Record<string, BoardData> = {}
  for (const id of Object.keys(boards)) if (live.has(id)) out[id] = boards[id]
  return out
}

function makeBoardElement(id: string, x: number, y: number): SceneElement {
  return restoreElements(
    [
      {
        type: 'embeddable',
        id: cryptoId(),
        x,
        y,
        width: BOARD_W,
        height: BOARD_H,
        link: BOARD_LINK_PREFIX + id,
        strokeColor: 'transparent',
        backgroundColor: 'transparent',
        roundness: { type: 3, value: BOARD_RADIUS }
      }
    ] as never,
    null
  )[0] as unknown as SceneElement
}

/**
 * Boards sem elemento no canvas (vindos da migração v1) ganham um elemento, empilhados
 * abaixo do conteúdo existente. Devolve só os elementos novos.
 */
function elementsForOrphans(elements: readonly SceneElement[], boards: Record<string, BoardData>): SceneElement[] {
  const live = liveBoardIds(elements)
  const orphans = Object.keys(boards).filter((id) => !live.has(id))
  if (orphans.length === 0) return []
  let minX = Infinity
  let maxY = -Infinity
  for (const e of elements) {
    if (e.isDeleted || typeof e.x !== 'number' || typeof e.y !== 'number') continue
    minX = Math.min(minX, e.x)
    maxY = Math.max(maxY, e.y + (e.height ?? 0), e.y)
  }
  const x = Number.isFinite(minX) ? minX : 0
  let y = Number.isFinite(maxY) ? maxY + BOARD_GAP + 20 : 0
  return orphans.map((id) => {
    const el = makeBoardElement(id, x, y)
    y += BOARD_H + BOARD_GAP
    return el
  })
}

/** O board só aceita links `heft-board://`; os demais seguem a regra padrão do Excalidraw. */
const validateEmbeddable = (link: string): boolean | undefined => (link.startsWith(BOARD_LINK_PREFIX) ? true : undefined)

function pickAppState(appState: unknown): AnyRecord {
  const src = appState as AnyRecord
  const out: AnyRecord = {}
  for (const k of APP_STATE_KEYS) if (src[k] !== undefined) out[k] = src[k]
  return out
}

interface Props {
  canvas: CanvasData
  store: BoardStore
  theme: Theme
  /** fonte efetiva do documento */
  font: FontKey
  linkTargets: string[]
  onChange: (patch: Partial<HeftDocument>) => void
  onOpenLink: (target: string) => void
}

export default function CanvasView({ canvas, store, theme, font, linkTargets, onChange, onOpenLink }: Props): React.JSX.Element {
  const onChangeRef = useRef(onChange)
  const onOpenLinkRef = useRef(onOpenLink)
  onChangeRef.current = onChange
  onOpenLinkRef.current = onOpenLink

  const apiRef = useRef<ExcalidrawImperativeAPI | null>(null)
  const [portal, setPortal] = useState<HTMLDivElement | null>(null)
  /** boards que ganharam elemento na abertura (migração): precisam ser salvos */
  const placedOnMount = useRef(false)

  // O Excalidraw é "não controlado": só lê o documento na montagem. O shell remonta
  // o editor ao trocar de aba/modo, então não há ressincronização aqui (evita loops).
  const initialData = useMemo<ExcalidrawInitialDataState>(() => {
    const { collaborators: _c, ...appState } = (canvas.appState ?? {}) as AnyRecord
    void _c
    const elements = structuredClone(canvas.elements ?? []) as SceneElement[]
    const extra = elementsForOrphans(elements, store.boards)
    placedOnMount.current = extra.length > 0
    return {
      elements: [...elements, ...extra],
      // a fonte do documento só vale quando o canvas salvo não tem uma própria
      appState: { ...appState, currentItemFontFamily: appState.currentItemFontFamily ?? fontOption(font).excalidraw },
      files: { ...(canvas.files ?? {}) },
      scrollToContent: extra.length > 0
    } as unknown as ExcalidrawInitialDataState
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  /** ids com elemento vivo; usado para não gravar boards de elementos apagados */
  const liveRef = useRef<Set<string>>(liveBoardIds((initialData.elements ?? []) as unknown as SceneElement[]))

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
    const live = liveBoardIds(elements)
    liveRef.current = live
    onChangeRef.current({
      canvas: {
        elements: structuredClone(elements) as unknown[],
        appState: pickAppState(p.appState),
        files
      },
      boards: pruneBoards(store.boards, live)
    })
  }, [store])

  // Alterações nos boards sobem na hora (o shell faz o debounce de gravação).
  useEffect(() => {
    store.onLocalChange = () => onChangeRef.current({ boards: pruneBoards(store.boards, liveRef.current) })
    return () => {
      store.onLocalChange = null
    }
  }, [store])

  // Ao desmontar (troca de vista/aba) grava o que ainda estava pendente.
  useEffect(() => () => flush(), [flush])

  const handleChange = useCallback(
    (elements: readonly SceneElement[], appState: unknown, files: unknown) => {
      const f = files as AnyRecord
      liveRef.current = liveBoardIds(elements)
      hideBoardLinkPopup(elements, appState as AnyRecord)
      const sig = [
        hashElementsVersion(elements as never),
        elements.length,
        Object.keys(f).sort().join(','),
        JSON.stringify({ ...pickAppState(appState), ...VIEW_KEYS })
      ].join('|')
      // A primeira chamada é o estado recém-carregado (pode estar normalizado pelo Excalidraw):
      // vira a linha de base e não é gravada.
      if (baseline.current === null) {
        baseline.current = sig
        if (!placedOnMount.current) return
        // boards da migração ganharam elemento agora: grava o resultado uma vez
        placedOnMount.current = false
      } else if (sig === baseline.current) {
        return
      }
      baseline.current = sig
      pending.current = { elements, appState, files: f }
      if (timer.current) clearTimeout(timer.current)
      timer.current = setTimeout(flush, SAVE_DEBOUNCE_MS)
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [flush]
  )

  /** O popup de link do Excalidraw mostraria "heft-board://…" ao selecionar um board: esconde. */
  function hideBoardLinkPopup(elements: readonly SceneElement[], appState: AnyRecord): void {
    if (!appState.showHyperlinkPopup) return
    const selected = Object.keys((appState.selectedElementIds ?? {}) as Record<string, boolean>).filter(
      (id) => (appState.selectedElementIds as Record<string, boolean>)[id]
    )
    if (selected.length !== 1) return
    const el = elements.find((e) => e.id === selected[0])
    if (el && isBoardElement(el)) {
      apiRef.current?.updateScene({
        appState: { showHyperlinkPopup: false } as never,
        captureUpdate: CaptureUpdateAction.NEVER
      })
    }
  }

  const handleLinkOpen = useCallback(
    (element: { link?: string | null }, event: { preventDefault: () => void }) => {
      const link = element.link ?? ''
      if (boardIdFromLink(link)) {
        event.preventDefault() // o "link" do board é só a ligação com os dados
        return
      }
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

  // ----- fonte do documento -> fonte padrão dos novos textos do canvas -----
  const appliedFont = useRef(font)
  useEffect(() => {
    if (appliedFont.current === font) return
    const api = apiRef.current
    if (!api) return
    appliedFont.current = font
    api.updateScene({
      appState: { currentItemFontFamily: fontOption(font).excalidraw } as never,
      captureUpdate: CaptureUpdateAction.NEVER
    })
  }, [font])

  // ----- boards no canvas -----
  const addBoard = useCallback(() => {
    const api = apiRef.current
    if (!api) return
    const s = api.getAppState()
    const cx = s.width / 2 / s.zoom.value - s.scrollX
    const cy = s.height / 2 / s.zoom.value - s.scrollY
    const id = cryptoId()
    const el = makeBoardElement(id, Math.round(cx - BOARD_W / 2), Math.round(cy - BOARD_H / 2))
    liveRef.current = new Set([...liveRef.current, id])
    store.set(id, newBoard())
    api.updateScene({
      elements: [...api.getSceneElements(), el] as never,
      appState: { selectedElementIds: { [el.id]: true } } as never,
      captureUpdate: CaptureUpdateAction.IMMEDIATELY
    })
    // já abre pronto para editar (clique fora desativa; arrastar/redimensionar exige desativar)
    const sceneEl = api.getSceneElements().find((e) => e.id === el.id)
    if (sceneEl) {
      api.updateScene({
        appState: { activeEmbeddable: { element: sceneEl, state: 'active' } } as never,
        captureUpdate: CaptureUpdateAction.NEVER
      })
    }
  }, [store])

  const renderEmbeddable = useCallback((element: { link?: string | null }): React.JSX.Element | null => {
    const id = boardIdFromLink(element.link)
    return id ? <BoardNode boardId={id} /> : null
  }, [])

  const env = useMemo<BoardEnv>(
    () => ({ store, theme, font, linkTargets, onOpenLink: (t) => onOpenLinkRef.current(t), portal }),
    [store, theme, font, linkTargets, portal]
  )

  return (
    <div className="hv-canvas">
      <BoardEnvContext.Provider value={env}>
        <Excalidraw
          initialData={initialData}
          excalidrawAPI={(api) => {
            apiRef.current = api
          }}
          theme={theme}
          langCode="pt-BR"
          onChange={handleChange as never}
          onLinkOpen={handleLinkOpen as never}
          validateEmbeddable={validateEmbeddable}
          renderEmbeddable={renderEmbeddable as never}
          renderTopRightUI={() => (
            <button type="button" className="hv-add-board" onClick={addBoard} title="Inserir um board kanban no centro da tela">
              <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
                <rect x="2.5" y="3" width="4.5" height="14" rx="1.6" />
                <rect x="8" y="3" width="4.5" height="9" rx="1.6" />
                <rect x="13.5" y="3" width="4" height="11.5" rx="1.6" />
              </svg>
              Board
            </button>
          )}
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
            <MainMenu.Item onSelect={addBoard}>Inserir board</MainMenu.Item>
            <MainMenu.Separator />
            <MainMenu.DefaultItems.SaveAsImage />
            <MainMenu.DefaultItems.SearchMenu />
            <MainMenu.DefaultItems.Help />
            <MainMenu.DefaultItems.ClearCanvas />
            <MainMenu.Separator />
            <MainMenu.DefaultItems.ChangeCanvasBackground />
          </MainMenu>
        </Excalidraw>
      </BoardEnvContext.Provider>
      <div className="hv-portal" ref={setPortal} />
    </div>
  )
}
