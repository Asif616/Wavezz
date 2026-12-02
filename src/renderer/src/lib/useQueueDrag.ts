import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { usePlayerStore } from '../store/playerStore'

interface Drag {
  from: number
  to: number
  dy: number
}

interface Session {
  pointer: number
  handle: HTMLButtonElement
  list: HTMLDivElement
  scroller: HTMLElement | null
  startY: number
  pointerY: number
  startTop: number
  rowHeight: number
  order: number[]
  cursor: number
  from: number
  active: boolean
  frame: number
  preview: Drag
}

export function useQueueDrag() {
  const listRef = useRef<HTMLDivElement>(null)
  const ref = useRef<Session | null>(null)
  const [drag, setDrag] = useState<Drag | null>(null)

  function stop(session: Session): void {
    ref.current = null
    cancelAnimationFrame(session.frame)
    if (session.handle.hasPointerCapture(session.pointer)) session.handle.releasePointerCapture(session.pointer)
  }

  function finish(commit: boolean): void {
    const session = ref.current
    if (!session) return
    stop(session)
    setDrag(null)
    const player = usePlayerStore.getState()
    if (commit && session.active && player.order === session.order && player.cursor === session.cursor) {
      player.moveUpcoming(session.cursor + 1 + session.from, session.cursor + 1 + session.preview.to)
    }
  }

  useEffect(() => () => {
    if (ref.current) stop(ref.current)
  }, [])

  function update(session: Session): void {
    const { from, rowHeight, startY, startTop, list, pointerY } = session
    const length = session.order.length - session.cursor - 1
    const offset = pointerY - startY + startTop - list.getBoundingClientRect().top
    const dy = Math.min((length - from - 1) * rowHeight, Math.max(-from * rowHeight, offset))
    const to = from + Math.round(dy / rowHeight)
    if (session.preview.dy === dy && session.preview.to === to) return
    session.preview = { from, to, dy }
    setDrag(session.preview)
  }

  function tick(): void {
    const session = ref.current
    if (!session?.active) return
    const player = usePlayerStore.getState()
    if (player.order !== session.order || player.cursor !== session.cursor) {
      finish(false)
      return
    }
    const bounds = session.scroller?.getBoundingClientRect()
    if (bounds && session.scroller) {
      const edge = 48
      const above = Math.max(0, Math.min(edge, bounds.top + edge - session.pointerY))
      const below = Math.max(0, Math.min(edge, session.pointerY - bounds.bottom + edge))
      if (above || below) session.scroller.scrollTop += Math.round((below - above) / 3)
    }
    update(session)
    session.frame = requestAnimationFrame(tick)
  }

  function start(event: PointerEvent<HTMLButtonElement>, index: number): void {
    const list = listRef.current
    const row = event.currentTarget.closest('[data-queue-row]')
    const player = usePlayerStore.getState()
    if (!list || !row || ref.current || !event.isPrimary || event.button !== 0 ||
      player.order.length - player.cursor <= 2) return
    const rowHeight = row.getBoundingClientRect().height
    if (!rowHeight) return
    event.currentTarget.focus({ preventScroll: true })
    event.currentTarget.setPointerCapture(event.pointerId)
    ref.current = {
      handle: event.currentTarget, pointer: event.pointerId, list, rowHeight,
      scroller: list.closest<HTMLElement>('[data-queue-scroll]'), startY: event.clientY, pointerY: event.clientY,
      startTop: list.getBoundingClientRect().top, order: player.order, cursor: player.cursor,
      from: index, active: false, frame: 0, preview: { from: index, to: index, dy: 0 }
    }
  }

  function move(event: PointerEvent<HTMLButtonElement>): void {
    const session = ref.current
    if (!session || event.pointerId !== session.pointer) return
    session.pointerY = event.clientY
    if (!session.active && Math.abs(session.pointerY - session.startY) >= 5) {
      session.active = true
      setDrag(session.preview)
      tick()
    }
  }

  function end(event: PointerEvent<HTMLButtonElement>, commit: boolean): void {
    const session = ref.current
    if (!session || event.pointerId !== session.pointer) return
    if (commit && session.active) {
      session.pointerY = event.clientY
      update(session)
    }
    finish(commit)
  }

  function offset(index: number): number {
    if (!drag || !ref.current) return 0
    if (index === drag.from) return drag.dy
    const { rowHeight } = ref.current
    if (index > drag.from && index <= drag.to) return -rowHeight
    if (index < drag.from && index >= drag.to) return rowHeight
    return 0
  }

  return { listRef, drag, start, move, end, cancel: () => finish(false), offset }
}
