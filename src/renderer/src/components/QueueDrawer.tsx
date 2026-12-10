import { useEffect, useRef, useState } from 'react'
import { GripVertical, Infinity, ListMusic, Play, Search, Shuffle, Trash2, X } from 'lucide-react'
import { usePlayerStore } from '../store/playerStore'
import { useUiStore } from '../store/uiStore'
import { Artwork } from './Artwork'
import { Equalizer } from './Equalizer'
import { EmptyState } from './EmptyState'
import { TrackMenu } from './TrackMenu'
import { AddToPlaylistButton, LikeButton } from './SaveTrackButtons'
import { cn, formatTrackDuration } from '../lib/format'
import { useQueueDrag } from '../lib/useQueueDrag'

export function QueueDrawer() {
  const queue = usePlayerStore((s) => s.queue)
  const order = usePlayerStore((s) => s.order)
  const cursor = usePlayerStore((s) => s.cursor)
  const current = usePlayerStore((s) => s.current)
  const isPlaying = usePlayerStore((s) => s.isPlaying)
  const shuffle = usePlayerStore((s) => s.shuffle)
  const repeat = usePlayerStore((s) => s.repeat)
  const keepPlaying = usePlayerStore((s) => s.keepPlaying)
  const toggleKeepPlaying = usePlayerStore((s) => s.toggleKeepPlaying)
  const findingRelated = usePlayerStore((s) => Boolean(s.current && s.relatedLoadingToken === s.requestToken))
  const jumpTo = usePlayerStore((s) => s.jumpTo)
  const removeFromQueue = usePlayerStore((s) => s.removeFromQueue)
  const clearQueue = usePlayerStore((s) => s.clearQueue)
  const toggleShuffle = usePlayerStore((s) => s.toggleShuffle)
  const moveUpcoming = usePlayerStore((s) => s.moveUpcoming)
  const sort = useQueueDrag()
  const [orderStatus, setOrderStatus] = useState('')

  const openSearch = useUiStore((s) => s.openSearch)
  const closeQueue = useUiStore((s) => s.closeQueue)
  const drawerRef = useRef<HTMLElement>(null)
  const closeRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const drawer = drawerRef.current
    closeRef.current?.focus({ preventScroll: true })
    return () => {
      const focused = document.activeElement
      if (focused === document.body || drawer?.contains(focused)) {
        document.getElementById('queue-toggle')?.focus({ preventScroll: true })
      }
    }
  }, [])

  const upcoming = order
    .slice(cursor + 1)
    .map((queueIndex, offset) => ({
      track: queue[queueIndex],
      orderPosition: cursor + 1 + offset,
      queueIndex
    }))
    .filter((entry) => Boolean(entry.track))

  return (
    <aside ref={drawerRef} id="queue-drawer" aria-label="Queue"
      className="wz-queue-enter absolute inset-y-0 right-0 z-[60] flex w-[min(420px,100%)] flex-col border-l border-primary/15 bg-[#131019] shadow-[-24px_0_64px_-22px_#000c]">
      <header className="shrink-0 border-b border-white/[0.07] bg-linear-to-br from-primary/7 to-transparent px-4 pb-3 pt-4">
        <div className="flex items-center gap-3">
          <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary/12 text-primary"><ListMusic size={19} /></span>
          <div className="min-w-0 flex-1">
            <h2 className="font-display text-[23px] font-semibold leading-none tracking-tight">Queue</h2>
            <p className="mt-1.5 text-[11px] text-white/50">
              {queue.length === 0 ? 'Nothing queued yet.' : `${queue.length} ${queue.length === 1 ? 'track' : 'tracks'} · repeat ${repeat}`}
            </p>
          </div>
          <button ref={closeRef} onClick={closeQueue} className="icon-btn h-8 w-8 shrink-0" aria-label="Close queue" title="Close queue">
            <X size={17} />
          </button>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-1.5">
          <button
            onClick={toggleKeepPlaying}
            aria-label="Keep playing"
            aria-pressed={keepPlaying}
            title="Add related songs when the queue runs low. Repeat takes priority."
            className={cn('btn-ghost px-2.5 py-1.5 text-[11px]', keepPlaying && 'border-primary/30 bg-primary/10 text-primary hover:bg-primary/15 hover:text-primary')}
          >
            <Infinity size={15} /> Keep playing
            <span className="text-[10px] uppercase tracking-wide opacity-70">{keepPlaying ? 'On' : 'Off'}</span>
          </button>
          <button
            onClick={toggleShuffle}
            aria-pressed={shuffle}
            className={cn('btn-ghost px-2.5 py-1.5 text-[11px]', shuffle && 'border-primary/30 bg-primary/10 text-primary hover:bg-primary/15 hover:text-primary')}
          >
            <Shuffle size={14} /> Shuffle {shuffle ? 'on' : 'off'}
          </button>
          {(upcoming.length > 0 || findingRelated) && (
            <button onClick={clearQueue} title="Clear upcoming tracks" className="btn-ghost ml-auto px-2.5 py-1.5 text-[11px] text-white/55 hover:text-red-300">
              <Trash2 size={13} /> Clear
            </button>
          )}
        </div>
      </header>

      <div data-queue-scroll className="app-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-5 pt-3">
      {queue.length === 0 || !current ? (
        <div className="panel">
          <EmptyState
            icon={<ListMusic size={24} strokeWidth={1.6} />}
            title="Your queue is empty"
            description="Play a song from search or the home feed and it will show up here."
            action={
              <button onClick={() => { closeQueue(); openSearch() }} className="btn-primary">
                <Search size={14} /> Find music
              </button>
            }
          />
        </div>
      ) : (
        <>
          <section aria-label="Now playing">
            <div className="panel flex items-center gap-3 p-3">
              <div className="relative">
                <Artwork src={current.thumbnail} className="h-12 w-12 rounded-lg" iconSize={18} />
                {isPlaying && (
                  <span className="absolute -bottom-1 -right-1 grid h-5 w-5 place-items-center rounded-full border border-[#0b0a0f] bg-primary text-[#16121f]">
                    <Equalizer className="scale-[0.75]" barClassName="bg-[#16121f]" />
                  </span>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="mb-1 text-[9.5px] font-semibold uppercase tracking-[0.16em] text-primary/80">Now playing</p>
                <p className="truncate font-display text-[16px] font-semibold leading-tight text-white" title={current.title}>{current.title}</p>
                <p className="mt-0.5 truncate text-[11px] text-white/55">
                  {current.artists.join(', ')}
                </p>
              </div>
              <div className="flex shrink-0 items-center">
                <LikeButton track={current} />
                <AddToPlaylistButton track={current} size="small" />
              </div>
            </div>
          </section>

          <section className="mt-5">
            <div className="mb-2 flex items-center justify-between px-1">
              <h2 className="font-display text-[16px] font-semibold text-white/85">Next up</h2>
              <span className="text-[10.5px] text-white/25">{upcoming.length} remaining</span>
            </div>
            <p id="queue-reorder-help" className="sr-only">Drag to reorder, or use the Up and Down arrow keys on a drag handle.</p>
            <p role="status" className="sr-only">{orderStatus}</p>

            {upcoming.length === 0 ? (
              <div className="panel px-5 py-8 text-center text-[12px] text-white/35">
                {findingRelated ? <span role="status">Finding related songs…</span> :
                  repeat === 'all' ? 'The queue will loop back to the start.' :
                  repeat === 'one' ? 'The current track will repeat.' : 'End of the queue.'}
              </div>
            ) : (
              <div ref={sort.listRef} className="panel isolate px-1.5 py-2">
                {upcoming.map(({ track, orderPosition, queueIndex }, index) => (
                  <div
                    key={`${track.id}-${queueIndex}`}
                    data-queue-row={track.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => jumpTo(orderPosition)}
                    onKeyDown={(event) => {
                      if (event.target !== event.currentTarget) return
                      if (event.key === 'Enter') jumpTo(orderPosition)
                    }}
                    style={sort.drag ? { transform: `translateY(${sort.offset(index)}px)` } : undefined}
                    className={cn(
                      'group relative grid cursor-pointer grid-cols-[24px_minmax(0,1fr)_auto_auto] items-center gap-1.5 rounded-xl px-1 py-1.5 hover:bg-white/[0.05]',
                      sort.drag?.from === index ? 'z-10 bg-[#211d2b] shadow-lg ring-1 ring-primary/30 hover:bg-[#211d2b]' :
                        'transition-[transform,background-color] duration-150 ease-out motion-reduce:transition-none'
                    )}
                  >
                    {upcoming.length > 1 ? (
                      <button type="button" className="icon-btn h-8 w-6 touch-none cursor-grab rounded-md text-white/40 hover:text-primary active:cursor-grabbing"
                        aria-label={`Reorder ${track.title}`} aria-describedby="queue-reorder-help" title="Drag to reorder"
                        onClick={(event) => event.stopPropagation()}
                        onPointerDown={(event) => sort.start(event, index)}
                        onPointerMove={sort.move}
                        onPointerUp={(event) => sort.end(event, true)}
                        onPointerCancel={(event) => sort.end(event, false)}
                        onLostPointerCapture={(event) => sort.end(event, false)}
                        onKeyDown={(event) => {
                          if (event.key === 'Escape' && sort.drag) {
                            event.stopPropagation()
                            sort.cancel()
                          }
                          if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
                          event.preventDefault()
                          event.stopPropagation()
                          if (sort.drag) return
                          const to = index + (event.key === 'ArrowUp' ? -1 : 1)
                          if (to >= 0 && to < upcoming.length) {
                            moveUpcoming(orderPosition, cursor + 1 + to)
                            setOrderStatus(`${track.title} moved to position ${to + 1} of ${upcoming.length}.`)
                            event.currentTarget.focus()
                          }
                        }}>
                        <GripVertical size={16} />
                      </button>
                    ) : <span className="text-center text-[10.5px] tabular-nums text-white/25">1</span>}
                    <div className="flex min-w-0 items-center gap-2">
                      <div className="relative">
                        <Artwork src={track.thumbnail} className="h-9 w-9" rounded="rounded-lg" iconSize={15} />
                        <span className="absolute inset-0 hidden place-items-center rounded-lg bg-black/50 group-hover:grid">
                          <Play size={14} fill="currentColor" />
                        </span>
                      </div>
                      <div className="min-w-0">
                        <p className="truncate text-[12.5px] font-medium text-white/85" title={track.title}>{track.title}</p>
                        <p className="mt-0.5 truncate text-[11px] text-white/38">{track.artists.join(', ')}</p>
                      </div>
                    </div>
                    <span className="text-[11px] tabular-nums text-white/30">{formatTrackDuration(track.duration)}</span>
                    <div className="flex items-center">
                      <TrackMenu track={track} onRemove={() => removeFromQueue(orderPosition)} />
                      <button
                        onClick={(event) => {
                          event.stopPropagation()
                          removeFromQueue(orderPosition)
                        }}
                        className="icon-btn h-7 w-7 opacity-50 group-hover:opacity-100 group-focus-within:opacity-100"
                        aria-label="Remove from queue"
                        title="Remove"
                      >
                        <X size={14} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}
      </div>
    </aside>
  )
}
