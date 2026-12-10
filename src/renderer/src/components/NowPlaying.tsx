import { useState } from 'react'
import {
  ChevronDown,
  Disc3,
  MicVocal,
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
import { cn, formatTime } from '../lib/format'
import { Artwork } from './Artwork'
import { Spinner } from './Spinner'
import { Slider } from './Slider'
import { LyricsPanel } from './LyricsPanel'
import { PlayingRecord } from './PlayingRecord'
import { AddToPlaylistButton, LikeButton } from './SaveTrackButtons'

export function NowPlaying() {
  const current = usePlayerStore((s) => s.current)
  const isPlaying = usePlayerStore((s) => s.isPlaying)
  const isLoading = usePlayerStore((s) => s.isLoading)
  const playbackError = usePlayerStore((s) => s.error)
  const autoplayBlocked = usePlayerStore((s) => s.autoplayBlocked)
  const progress = usePlayerStore((s) => s.progress)
  const duration = usePlayerStore((s) => s.duration)
  const volume = usePlayerStore((s) => s.volume)
  const muted = usePlayerStore((s) => s.muted)
  const repeat = usePlayerStore((s) => s.repeat)
  const shuffle = usePlayerStore((s) => s.shuffle)
  const queue = usePlayerStore((s) => s.queue)
  const order = usePlayerStore((s) => s.order)
  const cursor = usePlayerStore((s) => s.cursor)

  const toggle = usePlayerStore((s) => s.toggle)
  const next = usePlayerStore((s) => s.next)
  const prev = usePlayerStore((s) => s.prev)
  const seek = usePlayerStore((s) => s.seek)
  const setVolume = usePlayerStore((s) => s.setVolume)
  const toggleMute = usePlayerStore((s) => s.toggleMute)
  const toggleShuffle = usePlayerStore((s) => s.toggleShuffle)
  const cycleRepeat = usePlayerStore((s) => s.cycleRepeat)
  const jumpTo = usePlayerStore((s) => s.jumpTo)

  const close = useUiStore((s) => s.closeNowPlaying)
  const [showLyrics, setShowLyrics] = useState(false)

  if (!current) return null

  const total = duration || current.duration || 0
  const upcoming = order
    .slice(cursor + 1)
    .map((queueIndex) => queue[queueIndex])
    .filter(Boolean)
    .slice(0, 6)

  const VolumeIcon = muted || volume === 0 ? VolumeX : volume < 0.5 ? Volume1 : Volume2

  return (
    <section aria-label="Now playing details" className="wz-now-playing absolute inset-0 z-50 animate-fade">
      <div className="absolute inset-0 overflow-hidden bg-[#0b0a0f]">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_20%,color-mix(in_srgb,var(--color-primary)_18%,transparent),transparent_58%)]" />
      </div>

      <div className="relative flex h-full flex-col">
        <div className="flex h-14 shrink-0 items-center justify-between px-6">
          <button onClick={close} className="icon-btn h-9 w-9" aria-label="Close now playing" title="Close">
            <ChevronDown size={20} />
          </button>
          <div role="group" aria-label="Now playing view" className="flex gap-1 rounded-full bg-black/20 p-1">
            {[false, true].map((lyrics) => (
              <button key={String(lyrics)} aria-pressed={showLyrics === lyrics} onClick={() => setShowLyrics(lyrics)}
                className={cn('flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold', showLyrics === lyrics ? 'bg-primary/15 text-primary' : 'text-white/55 hover:text-white')}>
                {lyrics ? <><MicVocal size={14} aria-hidden="true" /> Lyrics</> : <><Disc3 size={14} aria-hidden="true" /> Now playing</>}
              </button>
            ))}
          </div>
          <span aria-hidden="true" className="w-9" />
        </div>

        <div className="wz-playing-stage flex min-h-0 flex-1" data-lyrics={showLyrics}>
          <div className="wz-deck app-scroll flex min-h-0 min-w-0 flex-1 flex-col items-center overflow-y-auto px-6 py-3">
          <div className="my-auto flex w-full max-w-[470px] flex-col items-center pb-3">
            <PlayingRecord key={current.id} thumbnail={current.thumbnail} spinning={isPlaying && !isLoading && !playbackError && !autoplayBlocked} />

            <div className="mt-4 w-full text-center">
              <h1 className="text-balance font-display text-[28px] font-semibold leading-[1.12] tracking-[-0.025em] text-white sm:text-[36px]">
                {current.title}
              </h1>
              <p className="mt-2.5 text-[13px] text-white/48">{current.artists.join(', ')}</p>
              {current.album?.name && <p className="mt-1 text-[11.5px] text-white/25">{current.album.name}</p>}
            </div>

            <div className="mt-4 w-full">
              <Slider value={progress} max={total} onSeek={seek} ariaLabel="Seek" />
              <div className="mt-1 flex justify-between text-[10px] tabular-nums text-white/35">
                <span>{formatTime(progress)}</span>
                <span>{formatTime(total)}</span>
              </div>
            </div>

            <div role="group" aria-label="Playback controls" className="mt-3 flex items-center gap-1">
              <button
                onClick={toggleShuffle}
                className={cn('icon-btn h-9 w-9', shuffle && 'bg-primary/12 text-primary hover:bg-primary/18 hover:text-primary')}
                aria-label="Shuffle"
              >
                <Shuffle size={16} />
              </button>
              <LikeButton track={current} size="large" />
              <button onClick={prev} className="icon-btn h-11 w-11" aria-label="Previous">
                <SkipBack size={21} fill="currentColor" />
              </button>
              <button
                onClick={toggle}
                className="grid h-14 w-14 place-items-center rounded-full bg-primary text-[#16121f] shadow-xl shadow-primary/20 transition hover:scale-[1.04] hover:brightness-110 active:scale-95"
                aria-label={isPlaying ? 'Pause' : 'Play'}
              >
                {isLoading && isPlaying ? (
                  <Spinner size={22} className="text-[#16121f]" />
                ) : isPlaying ? (
                  <Pause size={22} fill="currentColor" />
                ) : (
                  <Play size={22} fill="currentColor" className="ml-0.5" />
                )}
              </button>
              <button onClick={() => next()} className="icon-btn h-11 w-11" aria-label="Next">
                <SkipForward size={21} fill="currentColor" />
              </button>
              <AddToPlaylistButton track={current} size="large" />
              <button
                onClick={cycleRepeat}
                className={cn(
                  'icon-btn h-9 w-9',
                  repeat !== 'off' && 'bg-primary/12 text-primary hover:bg-primary/18 hover:text-primary'
                )}
                aria-label={`Repeat ${repeat}`}
              >
                {repeat === 'one' ? <Repeat1 size={16} /> : <Repeat size={16} />}
              </button>
            </div>

            <div className="mt-3 flex w-full max-w-[230px] items-center gap-2">
              <button onClick={toggleMute} className="icon-btn h-7 w-7" aria-label="Mute">
                <VolumeIcon size={15} />
              </button>
              <Slider value={muted ? 0 : volume} max={1} onSeek={setVolume} ariaLabel="Volume" />
            </div>
          </div>
          </div>

          {showLyrics ? <LyricsPanel key={current.id} track={current} /> : upcoming.length > 0 && (
            <aside className="wz-playing-up-next app-scroll hidden w-[32%] max-w-[340px] shrink-0 self-center overflow-y-auto px-3 py-4">
              <p className="mb-3 text-[9.5px] font-semibold uppercase tracking-[0.18em] text-white/28">Up next</p>
              <div className="space-y-0.5">
                {upcoming.map((track, index) => (
                  <button
                    key={`${track.id}-${index}`}
                    onClick={() => jumpTo(cursor + 1 + index)}
                    className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left transition-colors hover:bg-white/[0.055]"
                  >
                    <Artwork src={track.thumbnail} className="h-10 w-10" rounded="rounded-lg" iconSize={14} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[12px] font-medium text-white/78">{track.title}</p>
                      <p className="mt-0.5 truncate text-[10.5px] text-white/32">{track.artists.join(', ')}</p>
                    </div>
                  </button>
                ))}
              </div>
            </aside>
          )}
        </div>
      </div>
    </section>
  )
}
