import { useCallback, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type RefObject } from 'react'

const separatorWidth = 8
const explorerMinimum = 176
const codeMinimum = 320
const chatMinimum = 256

type Panel = 'explorer' | 'chat'
type Widths = { explorer: number; chat: number }
type WorkspaceStyle = CSSProperties & {
  '--workspace-explorer-track'?: string
  '--workspace-chat-track'?: string
}

function clamp(value: number, minimum: number, maximum: number) {
  return Math.min(Math.max(value, minimum), Math.max(minimum, maximum))
}

function bounds(panel: Panel, current: Widths, total: number): [number, number] {
  if (panel === 'explorer') return [0, Math.max(0, total - current.chat - codeMinimum)]

  return [chatMinimum, Math.max(chatMinimum, total - current.explorer - codeMinimum)]
}

function constrain(current: Widths, total: number): Widths {
  const explorer = current.explorer === 0 ? 0 : clamp(current.explorer, explorerMinimum, total - chatMinimum - codeMinimum)
  const chat = clamp(current.chat, chatMinimum, total - explorer - codeMinimum)

  return { explorer, chat }
}

function resize(panel: Panel, value: number, current: Widths, total: number) {
  const [minimum, maximum] = bounds(panel, current, total)
  if (panel === 'explorer') {
    const explorer = value < explorerMinimum / 2 ? 0 : clamp(value, explorerMinimum, maximum)

    return { ...current, explorer }
  }

  return { ...current, chat: clamp(value, minimum, maximum) }
}

export function useWorkspaceLayout({ workspace, explorer, chat }: {
  workspace: RefObject<HTMLDivElement | null>
  explorer: RefObject<HTMLElement | null>
  chat: RefObject<HTMLElement | null>
}) {
  const [widths, setWidths] = useState<Widths | null>(null)
  const [measured, setMeasured] = useState<Widths>({ explorer: 0, chat: 0 })
  const [available, setAvailable] = useState(0)
  const [dragging, setDragging] = useState<Panel | null>(null)
  const drag = useRef<{ panel: Panel; x: number; widths: Widths; available: number } | null>(null)
  const interacted = useRef(false)
  const lastExplorerWidth = useRef(224)

  function currentWidths(): Widths {
    return widths ?? {
      explorer: explorer.current?.getBoundingClientRect().width ?? 0,
      chat: chat.current?.getBoundingClientRect().width ?? 0,
    }
  }

  function currentAvailable() {
    return Math.max(0, (workspace.current?.getBoundingClientRect().width ?? 0) - separatorWidth * 2)
  }

  const apply = useCallback((next: Widths) => {
    interacted.current = true
    if (next.explorer > 0 && (drag.current?.panel !== 'explorer' || drag.current.widths.explorer === 0)) {
      lastExplorerWidth.current = next.explorer
    }
    setWidths(next)
  }, [])

  useLayoutEffect(() => {
    const element = workspace.current
    if (!element) return

    function measure() {
      const total = Math.max(0, (workspace.current?.getBoundingClientRect().width ?? 0) - separatorWidth * 2)
      setAvailable(total)
      if (interacted.current) {
        setWidths((previous) => previous ? constrain(previous, total) : previous)
      } else {
        setMeasured({
          explorer: explorer.current?.getBoundingClientRect().width ?? 0,
          chat: chat.current?.getBoundingClientRect().width ?? 0,
        })
      }
    }

    measure()
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(measure)
    observer?.observe(element)
    window.addEventListener('resize', measure)

    return () => {
      observer?.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [workspace, explorer, chat])

  useEffect(() => {
    if (!dragging) return

    function move(event: globalThis.PointerEvent) {
      const active = drag.current
      if (!active) return
      const delta = event.clientX - active.x
      const value = active.panel === 'explorer' ? active.widths.explorer + delta : active.widths.chat - delta
      apply(resize(active.panel, value, active.widths, active.available))
    }

    function stop() {
      const width = drag.current?.panel === 'explorer' ? explorer.current?.getBoundingClientRect().width : undefined
      if (width) lastExplorerWidth.current = width
      drag.current = null
      setDragging(null)
    }

    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', stop)
    window.addEventListener('pointercancel', stop)
    window.addEventListener('blur', stop)

    return () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', stop)
      window.removeEventListener('pointercancel', stop)
      window.removeEventListener('blur', stop)
    }
  }, [dragging, apply, explorer])

  function start(panel: Panel, event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || event.isPrimary === false) return
    event.preventDefault()
    event.currentTarget.focus()
    event.currentTarget.setPointerCapture?.(event.pointerId)
    const current = currentWidths()
    if (panel === 'explorer' && current.explorer > 0) lastExplorerWidth.current = current.explorer
    drag.current = { panel, x: event.clientX, widths: current, available: currentAvailable() }
    setDragging(panel)
  }

  function keyboard(panel: Panel, event: KeyboardEvent<HTMLDivElement>) {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
    event.preventDefault()
    const current = currentWidths()
    const total = currentAvailable()
    const [minimum, maximum] = bounds(panel, current, total)
    if (panel === 'explorer' && current.explorer > 0) lastExplorerWidth.current = current.explorer
    if (event.key === 'Home' || event.key === 'End') {
      const toMinimum = event.key === 'Home'
      const value = panel === 'chat' ? (toMinimum ? maximum : minimum) : (toMinimum ? minimum : maximum)
      apply(resize(panel, value, current, total))

      return
    }
    const direction = event.key === 'ArrowLeft' ? -1 : 1
    const step = (event.shiftKey ? 60 : 20) * direction * (panel === 'chat' ? -1 : 1)
    if (panel === 'explorer' && current.explorer === 0 && direction === 1) {
      apply(resize(panel, explorerMinimum, current, total))
    } else if (panel === 'explorer' && current.explorer === explorerMinimum && direction === -1) {
      apply(resize(panel, 0, current, total))
    } else {
      apply(resize(panel, current[panel] + step, current, total))
    }
  }

  function toggleExplorer() {
    const current = currentWidths()
    const total = currentAvailable()
    if (current.explorer > 0) lastExplorerWidth.current = current.explorer
    const next = current.explorer === 0 ? clamp(lastExplorerWidth.current, explorerMinimum, bounds('explorer', current, total)[1]) : 0
    apply(resize('explorer', next, current, total))
  }

  const current = widths ?? measured
  const collapsed = widths !== null && widths.explorer === 0
  const style: WorkspaceStyle = widths ? {
    '--workspace-explorer-track': `${widths.explorer}px`,
    '--workspace-chat-track': `${widths.chat}px`,
  } : {}
  const chatMax = Math.max(0, available - chatMinimum + separatorWidth)

  return {
    style, dragging, collapsed, toggleExplorer, start, keyboard,
    explorerValue: current.explorer,
    explorerMax: Math.max(0, available - current.chat - codeMinimum),
    chatValue: Math.max(0, available - current.chat + separatorWidth),
    chatMin: Math.min(current.explorer + separatorWidth + codeMinimum, chatMax),
    chatMax,
    chatWidth: current.chat,
  }
}
