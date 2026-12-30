// Canvas do iPhone: o Excalidraw só mostra. Nada do que acontece dentro dele é gravado; as únicas
// alterações são as de texto, calculadas sobre os elementos do arquivo (canvasText.ts).
import './assetPath'
import { useCallback, useEffect, useRef, useState } from 'react'
import { CaptureUpdateAction, Excalidraw, restoreElements, viewportCoordsToSceneCoords } from '@excalidraw/excalidraw'
import '@excalidraw/excalidraw/index.css'
import type { ExcalidrawImperativeAPI } from '@excalidraw/excalidraw/types'
import { fontOption, type FontKey } from '@shared/palette'
import { BOARD_LINK_PREFIX, cryptoId, type BoardData, type HeftDocument } from '@shared/types'
import { parseCanvasLink } from '@renderer/editors/visual/wikilinks'
import type { Theme } from '@renderer/editors/types'
import { boardIdFromLink, type DocPatch } from '../lib/doc'
import type { FileSession } from '../lib/session'
import { useApp } from '../lib/context'
import Sheet from '../ui/Sheet'
import { addText, cleanText, editText, hitTest, type CanvasEl, type Measure, type NewTextStyle } from './canvasText'

interface Props {
  session: FileSession
  doc: HeftDocument
  getDoc: () => HeftDocument | null
  apply: (patch: DocPatch) => void
  theme: Theme
  font: FontKey
  onOpenBoard: (id: string) => void
  onOpenLink: (target: string) => void
}

/** movimento máximo, em px de tela, para o toque não ser arrasto */
const TAP = 8

const FAMILY_NAMES: Record<number, string> = {
  1: 'Virgil',
  2: 'Helvetica',
  3: 'Cascadia',
  5: 'Excalifont',
  6: 'Nunito',
  7: 'Lilita One',
  8: 'Comic Shanns',
  9: 'Liberation Sans'
}

/** A medida do texto só é certa com a fonte carregada. */
async function loadFont(family: number, text: string): Promise<void> {
  try {
    await document.fonts.load(`20px "${FAMILY_NAMES[family] ?? 'Excalifont'}"`, text || 'a')
    await document.fonts.ready
  } catch {
    /* sem a fonte o Excalidraw mede com a de reserva */
  }
}

const restore = (elements: unknown[]): never => restoreElements(structuredClone(elements) as never, null) as never

const measure: Measure = (elements) =>
  restoreElements(elements as never, null, { repairBindings: true, refreshDimensions: true }) as unknown as CanvasEl[]

const signature = (elements: unknown[]): string =>
  (elements as CanvasEl[]).map((e) => `${e.id}:${e.version}:${e.versionNonce}:${e.isDeleted ? 1 : 0}`).join('|')

const elementsOf = (doc: HeftDocument): CanvasEl[] => doc.canvas.elements as CanvasEl[]

function newTextStyle(doc: HeftDocument, font: FontKey): NewTextStyle {
  const state = (doc.canvas.appState ?? {}) as Record<string, unknown>
  const color = state.currentItemStrokeColor
  return {
    fontSize: typeof state.currentItemFontSize === 'number' ? state.currentItemFontSize : 20,
    fontFamily: typeof state.currentItemFontFamily === 'number' ? state.currentItemFontFamily : fontOption(font).excalidraw,
    color: typeof color === 'string' && color !== 'transparent' ? color : '#1e1e1e'
  }
}

interface Panel {
  /** texto existente; ausente = novo, em `at` */
  id?: string
  at: { x: number; y: number }
  initial: string
  draft: string
  family: number
}

function BoardPreview({ board }: { board: BoardData | undefined }): React.JSX.Element {
  return (
    <div className="hm-preview" aria-hidden="true">
      <strong>{board?.title || 'Board'}</strong>
      <div>
        {board?.lists.map((l) => (
          <section key={l.id}>
            <b>{l.title}</b>
            {l.cards.slice(0, 7).map((c) => (
              <span key={c.id}>{c.title}</span>
            ))}
          </section>
        ))}
      </div>
    </div>
  )
}

export default function CanvasPane({ session, doc, getDoc, apply, theme, font, onOpenBoard, onOpenLink }: Props): React.JSX.Element {
  const { toast } = useApp()
  const [api, setApi] = useState<ExcalidrawImperativeAPI | null>(null)
  const [adding, setAdding] = useState(false)
  const [panel, setPanelState] = useState<Panel | null>(null)
  const panelRef = useRef<Panel | null>(null)
  const fitted = useRef(false)
  const gesture = useRef({ pointers: new Set<number>(), x: 0, y: 0, spoiled: false })

  const setPanel = (next: Panel | null): void => {
    panelRef.current = next
    setPanelState(next)
  }

  const [initialData] = useState(() => {
    const appState = (doc.canvas.appState ?? {}) as Record<string, unknown>
    return {
      elements: restore(doc.canvas.elements),
      appState: appState.viewBackgroundColor ? { viewBackgroundColor: appState.viewBackgroundColor as string } : {},
      files: { ...(doc.canvas.files ?? {}) } as never
    }
  })

  // texto editado aqui ou arquivo atualizado pelo sync: troca a cena sem perder zoom e posição
  const shown = useRef(signature(doc.canvas.elements))
  useEffect(() => {
    const next = signature(doc.canvas.elements)
    if (!api || next === shown.current) return
    shown.current = next
    api.addFiles(Object.values(doc.canvas.files ?? {}) as never)
    api.updateScene({ elements: restore(doc.canvas.elements), captureUpdate: CaptureUpdateAction.NEVER })
  }, [api, doc])

  const fit = (): void => {
    if (!api) return
    const elements = api.getSceneElements()
    if (elements.length) api.scrollToContent(elements, { fitToContent: true, animate: false, viewportZoomFactor: 0.9 })
  }

  /** Grava o rascunho do painel. Se o texto mudou por fora, entra como texto novo: nada se perde. */
  const commit = (closing = false): void => {
    const open = panelRef.current
    const current = getDoc()
    if (!open || !current) return
    const draft = cleanText(open.draft)
    if (draft === cleanText(open.initial)) return
    const elements = elementsOf(current)
    const style = newTextStyle(current, font)
    let id = open.id
    let next = elements
    const target = id ? elements.find((e) => e.id === id && !e.isDeleted) : undefined
    const changedOutside = !!id && (!target || cleanText(target.originalText ?? target.text ?? '') !== cleanText(open.initial))
    if (!draft.trim()) {
      if (id && closing) toast('Para apagar um texto, use o app de desktop. Nada mudou.')
      return
    }
    if (id && !changedOutside) next = editText(elements, id, draft, measure)
    else {
      const at = target ? { x: target.x, y: target.y + target.height + style.fontSize } : open.at
      id = cryptoId()
      next = addText(elements, at, draft, style, measure, id)
      if (changedOutside) toast('O texto original mudou. O seu entrou como um texto novo.')
    }
    if (next === elements) return
    // o mesmo painel continua apontando para o que acabou de ser gravado
    panelRef.current = { ...open, id, initial: draft }
    apply({ elements: next })
  }
  const commitRef = useRef(commit)
  commitRef.current = commit

  // o rascunho entra na versão deste aparelho antes de sincronizar, comparar ou resolver um conflito
  useEffect(() => session.onCollect(() => commitRef.current()), [session])

  // arquivo trocado por fora: o painel não pode reaplicar um texto que não existe mais
  useEffect(() => {
    const open = panelRef.current
    const current = getDoc()
    if (!open?.id || !current) return
    const target = elementsOf(current).find((e) => e.id === open.id && !e.isDeleted)
    if (!target || cleanText(target.originalText ?? target.text ?? '') !== cleanText(open.initial)) setPanel(null)
  }, [session.revision, getDoc])

  useEffect(() => {
    const onHide = (): void => {
      if (document.visibilityState !== 'hidden' || !panelRef.current) return
      commitRef.current()
      void session.flush()
    }
    document.addEventListener('visibilitychange', onHide)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      // voltar com o gesto do iOS também salva
      commitRef.current()
    }
  }, [session])

  const openText = (at: { x: number; y: number }, element?: CanvasEl): void => {
    const current = getDoc()
    if (!current) return
    const text = element ? (element.originalText ?? element.text ?? '') : ''
    const family = element?.fontFamily ?? newTextStyle(current, font).fontFamily
    void loadFont(family, text)
    setPanel({ id: element?.id, at, initial: text, draft: text, family })
  }

  const closePanel = async (): Promise<void> => {
    const open = panelRef.current
    if (!open) return
    await loadFont(open.family, open.draft)
    commitRef.current(true)
    setPanel(null)
  }

  const tap = (clientX: number, clientY: number): void => {
    const current = getDoc()
    if (!api || !current) return
    const state = api.getAppState()
    const { x, y } = viewportCoordsToSceneCoords({ clientX, clientY }, state)
    const elements = elementsOf(current)
    const hit = hitTest(elements, x, y, 12 / state.zoom.value)
    if (hit?.kind === 'text') {
      setAdding(false)
      openText({ x, y }, elements.find((e) => e.id === hit.id))
    } else if (adding) {
      setAdding(false)
      openText({ x, y })
    } else if (hit?.kind === 'board') onOpenBoard(hit.boardId)
    else if (hit?.kind === 'locked') toast('Este texto está travado no canvas.')
  }

  const renderEmbeddable = useCallback(
    (element: { link?: string | null }): React.JSX.Element | null => {
      const id = boardIdFromLink(element.link)
      return id ? <BoardPreview board={doc.boards[id]} /> : null
    },
    [doc.boards]
  )

  const empty = !elementsOf(doc).some((e) => !e.isDeleted)

  return (
    <div className="hm-canvas">
      <div
        className="hm-canvas-stage"
        onContextMenu={(e) => e.preventDefault()}
        onPointerDownCapture={(e) => {
          const g = gesture.current
          if (e.isPrimary) g.pointers.clear()
          g.pointers.add(e.pointerId)
          if (g.pointers.size === 1) {
            g.x = e.clientX
            g.y = e.clientY
            g.spoiled = false
          } else g.spoiled = true
        }}
        onPointerMoveCapture={(e) => {
          const g = gesture.current
          if (g.pointers.has(e.pointerId) && Math.hypot(e.clientX - g.x, e.clientY - g.y) >= TAP) g.spoiled = true
        }}
        onPointerUpCapture={(e) => {
          const g = gesture.current
          if (!g.pointers.delete(e.pointerId) || g.pointers.size || g.spoiled) return
          // o link do elemento (ícone) é tratado pelo próprio Excalidraw
          tap(e.clientX, e.clientY)
        }}
        onPointerCancelCapture={(e) => {
          gesture.current.pointers.delete(e.pointerId)
          gesture.current.spoiled = true
        }}
      >
        <Excalidraw
          initialData={initialData}
          excalidrawAPI={setApi}
          theme={theme}
          langCode="pt-BR"
          viewModeEnabled
          zenModeEnabled
          aiEnabled={false}
          validateEmbeddable={(link: string) => (link.startsWith(BOARD_LINK_PREFIX) ? true : undefined)}
          renderEmbeddable={renderEmbeddable as never}
          onLinkOpen={(element, event) => {
            event.preventDefault()
            const link = element.link ?? ''
            const board = boardIdFromLink(link)
            const target = parseCanvasLink(link)
            if (board) onOpenBoard(board)
            else if (target) onOpenLink(target)
            else if (/^https?:\/\//i.test(link)) void window.heft.openExternal(link)
          }}
          onChange={(_elements, state) => {
            // enquadra uma vez, quando a cena termina de carregar
            if (fitted.current || state.isLoading || !api || !state.width) return
            fitted.current = true
            requestAnimationFrame(fit)
          }}
        />
      </div>
      {empty && !adding && <p className="hm-canvas-hint">Canvas vazio. Toque em “＋ Texto” para escrever.</p>}
      <div className="hm-canvas-bar">
        {adding ? (
          <>
            <p role="status">Toque onde o texto deve ficar</p>
            <button type="button" className="hm-btn" onClick={() => setAdding(false)}>
              Cancelar
            </button>
          </>
        ) : (
          <>
            <button type="button" className="hm-btn" onClick={fit}>
              Ver tudo
            </button>
            <button type="button" className="hm-btn primary" onClick={() => setAdding(true)}>
              ＋ Texto
            </button>
          </>
        )}
      </div>
      {panel && (
        <Sheet title={panel.id ? 'Editar texto' : 'Novo texto'} onClose={() => void closePanel()}>
          <textarea
            className="hm-input"
            rows={4}
            autoFocus
            onFocus={(e) => e.currentTarget.setSelectionRange(e.currentTarget.value.length, e.currentTarget.value.length)}
            aria-label="Texto"
            value={panel.draft}
            style={{ fontFamily: `"${FAMILY_NAMES[panel.family] ?? 'Excalifont'}", sans-serif` }}
            onChange={(e) => {
              void loadFont(panel.family, e.target.value)
              setPanel({ ...panelRef.current!, draft: e.target.value })
            }}
          />
          <div className="hm-actions">
            <button type="button" className="hm-btn" onClick={() => setPanel(null)}>
              Cancelar
            </button>
            <button type="button" className="hm-btn primary" onClick={() => void closePanel()}>
              Pronto
            </button>
          </div>
        </Sheet>
      )}
    </div>
  )
}
