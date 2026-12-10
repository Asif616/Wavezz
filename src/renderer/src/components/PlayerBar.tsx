import {
  AlertCircle,
  ChevronUp,
  ListMusic,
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
import { usePlayerStore } from '../store/playerStore'
import { useUiStore } from '../store/uiStore'
import { formatTime } from '../lib/format'
import { Artwork } from './Artwork'
import { Spinner } from './Spinner'
import { Slider } from './Slider'
import { AddToPlaylistButton, LikeButton } from './SaveTrackButtons'
import { cn } from '../lib/format'

export function PlayerBar() {
  const current = usePlayerStore((s) => s.current)
  const isPlaying = usePlayerStore((s) => s.isPlaying)
  const isLoading = usePlayerStore((s) => s.isLoading)
  const progress = usePlayerStore((s) => s.progress)
  const duration = usePlayerStore((s) => s.duration)
  const volume = usePlayerStore((s) => s.volume)
  const muted = usePlayerStore((s) => s.muted)
  const repeat = usePlayerStore((s) => s.repeat)
  const shuffle = usePlayerStore((s) => s.shuffle)
  const error = usePlayerStore((s) => s.error)
  const queueLength = usePlayerStore((s) => s.queue.length)

  const toggle = usePlayerStore((s) => s.toggle)
  const next = usePlayerStore((s) => s.next)
  const prev = usePlayerStore((s) => s.prev)
  const seek = usePlayerStore((s) => s.seek)
  const setVolume = usePlayerStore((s) => s.setVolume)
  const toggleMute = usePlayerStore((s) => s.toggleMute)
  const toggleShuffle = usePlayerStore((s) => s.toggleShuffle)
  const cycleRepeat = usePlayerStore((s) => s.cycleRepeat)

  const openNowPlaying = useUiStore((s) => s.openNowPlaying)
  const queueOpen = useUiStore((s) => s.queueOpen)
  const toggleQueue = useUiStore((s) => s.toggleQueue)

  const total = duration || current?.duration || 0
  const VolumeIcon = muted || volume === 0 ? VolumeX : volume < 0.5 ? Volume1 : Volume2

  return (
    <footer className="relative z-50 h-[94px] shrink-0 border-t border-white/[0.065] bg-[#0d0c12]/88 px-4 backdrop-blur-2xl">
      <div className="grid h-full grid-cols-[minmax(0,1fr)_minmax(300px,560px)_minmax(0,1fr)] items-center gap-5">
        {/* Now playing */}
        <div className="flex min-w-0 items-center gap-3">
          {current ? (
            <button
              onClick={openNowPlaying}
              className="group flex min-w-0 items-center gap-3 rounded-xl pr-3 text-left transition-colors hover:bg-white/[0.035]"
              title="Open now playing"
            >
              <div className="relative">
                <Artwork src={current.thumbnail} className="h-[54px] w-[54px]" rounded="rounded-[11px]" iconSize={18} />
                <span className="absolute inset-0 grid place-items-center rounded-[11px] bg-black/45 opacity-0 transition-opacity group-hover:opacity-100">
                  <ChevronUp size={18} />
                </span>
              </div>
              <div className="min-w-0">
                <p data-testid="player-title" className="flex items-center gap-1.5 truncate text-[13px] font-semibold text-white/90">
                  {current.title}
                  {error && (
                    <span title={error}>
                      <AlertCircle size={13} className="shrink-0 text-red-300" />
                    </span>
                  )}
                </p>
                <p className="mt-0.5 truncate text-[11.5px] text-white/42">{current.artists.join(', ')}</p>
              </div>
            </button>
          ) : (
            <div className="flex min-w-0 items-center gap-3">
              <div className="grid h-[54px] w-[54px] place-items-center rounded-[11px] border border-white/[0.06] bg-white/[0.025] text-white/20">
                <ListMusic size={19} />
              </div>
              <div className="min-w-0">
                <p className="truncate text-[13px] font-medium text-white/55">Nothing playing</p>
                <p className="mt-0.5 text-[11px] text-white/28">Pick a track to start streaming</p>
              </div>
            </div>
          )}
        </div>

        {/* Controls */}
        <div className="flex min-w-0 flex-col items-center gap-1">
          <div role="group" aria-label="Playback controls" className="flex items-center gap-1">
            <button
              onClick={toggleShuffle}
              className={cn(
                'icon-btn relative h-8 w-8',
                shuffle && 'bg-primary/10 text-primary hover:bg-primary/15 hover:text-primary'
              )}
              aria-label="Shuffle"
              title={shuffle ? 'Shuffle on' : 'Shuffle off'}
            >
              <Shuffle size={15} />
              {shuffle && <span className="absolute -bottom-0.5 h-1 w-1 rounded-full bg-primary" />}
            </button>

            {current ? <LikeButton track={current} /> : <span aria-hidden="true" className="size-8 shrink-0" />}

            <button
              onClick={prev}
              disabled={!current}
              className="icon-btn h-9 w-9"
              aria-label="Previous track"
              title="Previous"
            >
              <SkipBack size={18} fill="currentColor" />
            </button>

            <button
              onClick={toggle}
              disabled={!current}
              data-testid="play-toggle"
              className="mx-1.5 grid h-10 w-10 place-items-center rounded-full bg-primary text-[#16121f] shadow-lg shadow-primary/20 transition hover:scale-[1.04] hover:brightness-110 active:scale-95 disabled:opacity-40 disabled:hover:scale-100"
              aria-label={isPlaying ? 'Pause' : 'Play'}
              title={isPlaying ? 'Pause' : 'Play'}
            >
              {isLoading && isPlaying ? (
                <Spinner size={18} className="text-[#16121f]" />
              ) : isPlaying ? (
                <Pause size={18} fill="currentColor" />
              ) : (
                <Play size={18} fill="currentColor" className="ml-0.5" />
              )}
            </button>

            <button
              onClick={() => next()}
              disabled={!current}
              className="icon-btn h-9 w-9"
              aria-label="Next track"
              title="Next"
            >
              <SkipForward size={18} fill="currentColor" />
            </button>

            {current ? <AddToPlaylistButton track={current} /> : <span aria-hidden="true" className="size-8 shrink-0" />}

            <button
              onClick={cycleRepeat}
              className={cn(
                'icon-btn relative h-8 w-8',
                repeat !== 'off' && 'bg-primary/10 text-primary hover:bg-primary/15 hover:text-primary'
              )}
              aria-label={`Repeat ${repeat}`}
              title={`Repeat ${repeat}`}
            >
              {repeat === 'one' ? <Repeat1 size={15} /> : <Repeat size={15} />}
              {repeat !== 'off' && <span className="absolute -bottom-0.5 h-1 w-1 rounded-full bg-primary" />}
            </button>
          </div>

          <div className="flex w-full items-center gap-2">
            <span className="w-9 text-right text-[10px] tabular-nums text-white/35">{formatTime(progress)}</span>
            <Slider
              value={progress}
              max={total}
              onSeek={seek}
              ariaLabel="Seek"
              disabled={!current || total <= 0}
              className="flex-1"
            />
            <span className="w-9 text-[10px] tabular-nums text-white/35">{formatTime(total)}</span>
          </div>
        </div>

        {/* Right side */}
        <div className="flex min-w-0 items-center justify-end gap-2">
          <div className="hidden items-center gap-1.5 xl:flex">
            <button onClick={toggleMute} className="icon-btn h-8 w-8" aria-label="Mute" title={muted ? 'Unmute' : 'Mute'}>
              <VolumeIcon size={17} />
            </button>
            <div className="w-[92px]">
              <Slider
                value={muted ? 0 : volume}
                max={1}
                onSeek={setVolume}
                ariaLabel="Volume"
              />
            </div>
          </div>

          <button
            id="queue-toggle"
            onClick={toggleQueue}
            className={cn(
              'icon-btn relative h-9 w-9',
              queueOpen && 'bg-primary/15 text-primary'
            )}
            aria-label="Queue"
            aria-expanded={queueOpen}
            aria-controls={queueOpen ? 'queue-drawer' : undefined}
            title="Queue"
          >
            <ListMusic size={17} />
            {queueLength > 0 && (
              <span className="absolute -right-0.5 -top-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-primary px-1 text-[9px] font-bold text-[#16121f]">
                {queueLength > 99 ? '99+' : queueLength}
              </span>
            )}
          </button>
        </div>
      </div>
    </footer>
  )
}
