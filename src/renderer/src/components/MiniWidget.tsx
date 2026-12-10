import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import {
  ArrowUpRight,
  ChevronDown,
  Heart,
  Minus,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume1,
  Volume2,
  VolumeX
} from 'lucide-react'
import type { MiniCommand, MiniPlayerSnapshot } from '@shared/types'
import { cn, formatTime } from '../lib/format'
import { PlayingRecord } from './PlayingRecord'
import { Slider } from './Slider'
import { Spinner } from './Spinner'

export function MiniWidget() {
  const [snapshot, setSnapshot] = useState<MiniPlayerSnapshot | null>(null)
  const [expanded, setExpandedState] = useState(false)
  const drag = useRef<{
    startX: number
    startY: number
    moved: boolean
    pointerId: number
  } | null>(null)
  const hidEmpty = useRef(false)

  useEffect(() => {
    let cancelled = false
    const off = window.wavezz.mini.onState((state) => {
      if (cancelled) return
      setSnapshot(state)
      setExpandedState(state.expanded)
    })
    window.wavezz.mini
      .getState()
      .then((state) => {
        if (!cancelled && state) {
          setSnapshot(state)
          setExpandedState(state.expanded)
        }
      })
      .catch(() => {})
    window.wavezz.mini.ready()
    return () => {
      cancelled = true
      off()
    }
  }, [])

  useEffect(() => {
    if (snapshot && !snapshot.current && !hidEmpty.current) {
      hidEmpty.current = true
      window.wavezz.mini.hideWidget()
    }
    if (snapshot?.current) hidEmpty.current = false
  }, [snapshot])

  // Esc collapses the expanded card back to the disc (the − button hides).
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape' || !expanded) return
      setExpandedState(false)
      window.wavezz.mini.setExpanded(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [expanded])

  if (!snapshot || !snapshot.current) return null

  const { current } = snapshot
  const spinning = snapshot.isPlaying && !snapshot.isLoading && !snapshot.error
  const total = snapshot.duration || current.duration || 0
  const VolumeIcon = snapshot.muted || snapshot.volume === 0 ? VolumeX : snapshot.volume < 0.5 ? Volume1 : Volume2

  const send = (command: MiniCommand): void => window.wavezz.mini.sendCommand(command)

  const setExpanded = (value: boolean): void => {
    setExpandedState(value)
    window.wavezz.mini.setExpanded(value)
  }

  // Manual window drag shared by collapsed disc + expanded card. Pointer
  // movement beyond a small threshold counts as a drag (main moves the
  // window); a stationary press counts as a click for the disc.
  const beginPointerDrag = (event: ReactPointerEvent): void => {
    if (event.button !== 0) return
    drag.current = {
      startX: event.clientX,
      startY: event.clientY,
      moved: false,
      pointerId: event.pointerId
    }
    try {
      event.currentTarget.setPointerCapture(event.pointerId)
    } catch {
      // capture is best-effort
    }
    window.wavezz.mini.dragStart(event.screenX, event.screenY)
  }

  const movePointerDrag = (event: ReactPointerEvent): void => {
    const current = drag.current
    if (!current || current.pointerId !== event.pointerId) return
    if (Math.hypot(event.clientX - current.startX, event.clientY - current.startY) > 6) {
      current.moved = true
    }
    if (current.moved) window.wavezz.mini.dragMove(event.screenX, event.screenY)
  }

  const endPointerDrag = (event: ReactPointerEvent, onClick?: () => void): void => {
    const current = drag.current
    drag.current = null
    window.wavezz.mini.dragEnd()
    if (!current || current.pointerId !== event.pointerId) return
    const movedFar =
      current.moved || Math.hypot(event.clientX - current.startX, event.clientY - current.startY) > 6
    if (!movedFar) onClick?.()
  }

  const cancelPointerDrag = (): void => {
    drag.current = null
    window.wavezz.mini.dragEnd()
  }

  const playButton = (sizeClass: string, iconSize: number, testId: string) => (
    <button
      type="button"
      data-testid={testId}
      onClick={() => send({ type: 'toggle' })}
      className={cn(
        'grid shrink-0 place-items-center rounded-full bg-primary text-[#16121f] shadow-lg shadow-primary/20 transition hover:scale-[1.05] hover:brightness-110 active:scale-95',
        sizeClass
      )}
      aria-label={snapshot.isPlaying ? 'Pause' : 'Play'}
      title={snapshot.isPlaying ? 'Pause' : 'Play'}
    >
      {snapshot.isLoading && snapshot.isPlaying ? (
        <Spinner size={iconSize} className="text-[#16121f]" />
      ) : snapshot.isPlaying ? (
        <Pause size={iconSize} fill="currentColor" />
      ) : (
        <Play size={iconSize} fill="currentColor" className="ml-0.5" />
      )}
    </button>
  )

  if (!expanded) {
    // Manual drag (not -webkit-app-region): pointer movement decides between
    // window-drag and click-to-expand, so real mouse clicks can't be
    // swallowed by a drag region. Main process moves the window.
    return (
      <div className="wz-widget-root relative h-full w-full select-none">
        <div
          role="button"
          tabIndex={0}
          data-testid="mini-expand"
          aria-label="Expand mini player"
          title="Expand mini player"
          className="wz-mini-disc absolute left-0 top-0 size-[84px] cursor-pointer touch-none rounded-full"
          onPointerDown={beginPointerDrag}
          onPointerMove={movePointerDrag}
          onPointerUp={(event) => endPointerDrag(event, () => setExpanded(true))}
          onPointerCancel={cancelPointerDrag}
          onKeyDown={(event) => {
            if (event.key === 'Enter' || event.key === ' ') {
              event.preventDefault()
              setExpanded(true)
            }
          }}
        >
          <PlayingRecord thumbnail={current.thumbnail} spinning={spinning} glow={false} style={{ width: '100%', height: '100%' }} />
        </div>
        {/* Badge centered on the disc's rim (disc center 42,42 r42; badge
            center ~72,72) so it stays attached while the disc spins. */}
        <div className="absolute bottom-[10px] right-[10px] z-10">
          {playButton('size-[28px]', 14, 'mini-toggle')}
        </div>
      </div>
    )
  }

  return (
    <div
      data-testid="mini-expanded"
      onPointerDown={beginPointerDrag}
      onPointerMove={movePointerDrag}
      onPointerUp={(event) => endPointerDrag(event, () => setExpanded(false))}
      onPointerCancel={cancelPointerDrag}
      style={{ width: 560, height: 172 }}
      // No box-shadow: the card fills the whole window, so a shadow would be
      // clipped into the square corners instead of fading on transparency.
      className="wz-mini-card relative flex touch-none select-none flex-col overflow-hidden rounded-[26px] border border-white/10 bg-[#12101a] px-5 pb-2.5 pt-3"
    >
      {/* Drag handle dots (visual only, like the mockup) */}
      <div aria-hidden="true" className="pointer-events-none absolute left-3 top-3 grid grid-cols-3 gap-[3px]">
        {Array.from({ length: 9 }).map((_, i) => (
          <span key={i} className="size-[3px] rounded-full bg-white/35" />
        ))}
      </div>

      {/* Window actions */}
      <div className="absolute right-3 top-3 z-20 flex items-center gap-1.5" onPointerDown={(event) => event.stopPropagation()}>
        <button
          type="button"
          data-testid="mini-hide"
          onClick={() => window.wavezz.mini.hideWidget()}
          className="icon-btn size-8 bg-white/[0.06]"
          aria-label="Hide mini player"
          title="Hide widget"
        >
          <Minus size={15} />
        </button>
        <button
          type="button"
          data-testid="mini-collapse"
          onClick={() => setExpanded(false)}
          className="icon-btn size-8 bg-white/[0.06]"
          aria-label="Collapse mini player"
          title="Collapse to disc"
        >
          <ChevronDown size={16} />
        </button>
        <button
          type="button"
          data-testid="mini-open-full"
          onClick={() => window.wavezz.mini.openFullApp()}
          className="icon-btn size-8 bg-white/[0.06]"
          aria-label="Open full app"
          title="Open full app"
        >
          <ArrowUpRight size={16} />
        </button>
      </div>

      <div className="flex min-h-0 flex-1 items-center gap-4">
        <div className="wz-widget-root size-[108px] shrink-0 cursor-pointer" title="Click to collapse">
          <PlayingRecord thumbnail={current.thumbnail} spinning={spinning} glow={false} style={{ width: '100%', height: '100%' }} />
        </div>

        <div className="flex min-w-0 flex-1 flex-col justify-center">
          <div className="flex items-center gap-2 pr-28">
            <div className="min-w-0">
              <p className="truncate font-display text-[18px] font-semibold leading-tight text-white">
                {current.title}
              </p>
              <p className="mt-0.5 truncate text-[13px] text-white/50">{current.artists.join(', ')}</p>
            </div>
            <div className="shrink-0" onPointerDown={(event) => event.stopPropagation()}>
              <button
                type="button"
                data-testid="mini-like"
                onClick={() => send({ type: 'toggleLike' })}
                aria-label="Like song"
                aria-pressed={snapshot.liked}
                title={snapshot.liked ? 'Remove from Liked Songs' : 'Add to Liked Songs'}
                className={cn(
                  'icon-btn size-9',
                  snapshot.liked && 'bg-primary/10 text-primary hover:text-primary'
                )}
              >
                <Heart size={17} fill={snapshot.liked ? 'currentColor' : 'none'} />
              </button>
            </div>
          </div>

          <div role="group" aria-label="Playback controls" className="mt-3 flex items-center gap-1" onPointerDown={(event) => event.stopPropagation()}>
            <button
              type="button"
              onClick={() => send({ type: 'toggleShuffle' })}
              aria-label="Shuffle"
              aria-pressed={snapshot.shuffle}
              title={snapshot.shuffle ? 'Shuffle on' : 'Shuffle off'}
              className={cn(
                'icon-btn relative size-9',
                snapshot.shuffle && 'bg-primary/10 text-primary hover:bg-primary/15 hover:text-primary'
              )}
            >
              <Shuffle size={16} />
              {snapshot.shuffle && <span className="absolute -bottom-0.5 h-1 w-1 rounded-full bg-primary" />}
            </button>
            <button
              type="button"
              onClick={() => send({ type: 'prev' })}
              className="icon-btn size-10"
              aria-label="Previous track"
              title="Previous"
            >
              <SkipBack size={19} fill="currentColor" />
            </button>
            {playButton('size-[48px]', 20, 'mini-toggle')}
            <button
              type="button"
              onClick={() => send({ type: 'next' })}
              className="icon-btn size-10"
              aria-label="Next track"
              title="Next"
            >
              <SkipForward size={19} fill="currentColor" />
            </button>
            <button
              type="button"
              onClick={() => send({ type: 'cycleRepeat' })}
              aria-label={`Repeat ${snapshot.repeat}`}
              title={`Repeat ${snapshot.repeat}`}
              className={cn(
                'icon-btn relative size-9',
                snapshot.repeat !== 'off' && 'bg-primary/10 text-primary hover:bg-primary/15 hover:text-primary'
              )}
            >
              {snapshot.repeat === 'one' ? <Repeat1 size={16} /> : <Repeat size={16} />}
              {snapshot.repeat !== 'off' && <span className="absolute -bottom-0.5 h-1 w-1 rounded-full bg-primary" />}
            </button>

            <div className="ml-3 flex items-center gap-2 border-l border-white/10 pl-4">
              <button
                type="button"
                onClick={() => send({ type: 'toggleMute' })}
                className="icon-btn size-9"
                aria-label={snapshot.muted ? 'Unmute' : 'Mute'}
                title={snapshot.muted ? 'Unmute' : 'Mute'}
              >
                <VolumeIcon size={18} />
              </button>
              <div className="w-[80px]">
                <Slider
                  value={snapshot.muted ? 0 : snapshot.volume}
                  max={1}
                  onSeek={(value) => send({ type: 'setVolume', value })}
                  ariaLabel="Volume"
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2.5 pt-2" onPointerDown={(event) => event.stopPropagation()}>
        <span className="w-9 text-right text-[11px] tabular-nums text-white/45">{formatTime(snapshot.progress)}</span>
        <Slider
          value={snapshot.progress}
          max={total}
          onSeek={(value) => send({ type: 'seek', value })}
          ariaLabel="Seek"
          disabled={total <= 0}
          className="flex-1"
        />
        <span className="w-9 text-[11px] tabular-nums text-white/45">{formatTime(total)}</span>
      </div>
    </div>
  )
}
