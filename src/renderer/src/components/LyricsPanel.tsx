import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { LocateFixed } from 'lucide-react'
import type { LyricLine, Lyrics, Track } from '@shared/types'
import { currentLyricIndex } from '@shared/lyricTiming'
import { usePlayerStore } from '../store/playerStore'
import { cn, formatTime } from '../lib/format'
import { Spinner } from './Spinner'

function TimedLyrics({ lines, credit }: { lines: LyricLine[]; credit?: string }) {
  const index = usePlayerStore((state) => currentLyricIndex(lines, state.progress))
  const seek = usePlayerStore((state) => state.seek)
  const scroller = useRef<HTMLDivElement>(null)
  const [following, setFollowing] = useState(true)
  const focusIndex = index < 0 ? lines.findIndex((line) => line.text) : index

  useLayoutEffect(() => {
    if (!following || focusIndex < 0) return
    const view = scroller.current
    if (!view) return
    const moveToLine = (smooth: boolean): void => {
      const line = view.querySelector<HTMLElement>(`[data-line="${focusIndex}"]`)
      if (!line) return
      const top = line.getBoundingClientRect().top - view.getBoundingClientRect().top + view.scrollTop
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      view.scrollTo({ top: top - (view.clientHeight - line.offsetHeight) * 0.43, behavior: smooth && !reduced ? 'smooth' : 'instant' })
    }
    moveToLine(true)
    let size = `${view.clientWidth}:${view.clientHeight}`
    const resize = new ResizeObserver(() => {
      const next = `${view.clientWidth}:${view.clientHeight}`
      if (size === next) return
      size = next
      moveToLine(false)
    })
    resize.observe(view)
    return () => resize.disconnect()
  }, [focusIndex, following])

  return (
    <>
      <div className="flex min-h-10 shrink-0 flex-wrap items-center justify-between gap-2 border-b border-white/8 px-5 pb-2 sm:px-7">
        <span className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-primary/75">
          <span className="size-1.5 rounded-full bg-primary" /> Synced lyrics
        </span>
        {!following && (
          <button className="btn-ghost px-3 py-1.5 text-[11px]" onClick={() => setFollowing(true)}>
            <LocateFixed size={13} /> Follow lyrics
          </button>
        )}
      </div>
      <div
        ref={scroller}
        aria-label="Timed lyric lines"
        tabIndex={0}
        className="app-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-[clamp(36px,16vh,145px)] focus-visible:outline-1 focus-visible:outline-primary/45 sm:px-6"
        onWheel={() => setFollowing(false)}
        onTouchMove={() => setFollowing(false)}
        onPointerDown={(event) => {
          if (event.target === event.currentTarget && event.clientX >= event.currentTarget.getBoundingClientRect().left + event.currentTarget.clientWidth) setFollowing(false)
        }}
        onKeyDown={(event) => {
          if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End'].includes(event.key)) setFollowing(false)
        }}
      >
        <ol className="space-y-1">
          {lines.map((line, i) => (
            <li key={line.at} data-line={i} aria-hidden={!line.text || undefined} className={!line.text ? 'h-5' : undefined}>
              {line.text && (
                <button type="button" aria-current={i === index ? 'true' : undefined}
                  title={`Play from ${formatTime(line.at)}`}
                  onClick={() => { seek(line.at); setFollowing(true) }}
                  className={cn(
                    'block w-full whitespace-pre-line break-words rounded-xl px-3.5 py-2 text-left font-display text-[clamp(20px,3.2cqw,33px)] font-semibold leading-tight tracking-tight transition-colors duration-200 motion-reduce:transition-none',
                    i === index ? 'text-primary' : 'text-white/44 hover:text-white/80'
                  )}>
                  {line.text}
                </button>
              )}
            </li>
          ))}
        </ol>
        {credit && <p className="mt-8 px-3.5 text-xs text-white/45">{credit}</p>}
      </div>
    </>
  )
}

export function LyricsPanel({ track }: { track: Track }) {
  const [lyrics, setLyrics] = useState<Lyrics | null>()
  const [error, setError] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const artists = track.artists
  const duration = usePlayerStore((s) => s.duration)
  const matchDuration = Math.round(!track.duration || (duration && Math.abs(duration - track.duration) > 2) ? duration : track.duration)

  useEffect(() => {
    let active = true
    setLyrics(undefined)
    setError(false)
    window.wavezz.lyrics(track.id, {
      title: track.title,
      artists,
      album: track.album?.name,
      duration: matchDuration
    }).then((result) => {
      if (active) setLyrics(result)
    }).catch(() => {
      if (active) setError(true)
    })
    return () => { active = false }
  }, [track.id, track.title, artists, track.album?.name, matchDuration, attempt])

  return (
    <article aria-label="Lyrics" className="mx-auto mb-3 flex min-h-0 min-w-0 max-w-[760px] flex-1 flex-col">
      <header className="wz-lyrics-track shrink-0 px-5 pb-3 pt-4 sm:px-7">
        <h2 className="truncate font-display text-2xl font-semibold" title={track.title}>{track.title}</h2>
        <p className="mt-1 truncate text-sm text-white/55">{track.artists.join(', ')}</p>
      </header>
      {lyrics?.lines ? <TimedLyrics lines={lyrics.lines} credit={lyrics.credit} /> : (
        <div className="app-scroll min-h-0 flex-1 overflow-y-auto border-t border-white/8 px-5 pb-10 pt-5 sm:px-7">
          {error ? (
          <div role="status" className="text-sm text-white/65">
            <p>Couldn’t load lyrics. Check your connection and try again.</p>
            <button className="btn-ghost mt-3" onClick={() => setAttempt((n) => n + 1)}>Try again</button>
          </div>
        ) : lyrics === undefined ? (
          <p role="status" className="flex items-center gap-2 text-sm text-white/60"><Spinner size={16} /> Loading lyrics…</p>
        ) : lyrics === null ? (
          <p role="status" className="text-sm text-white/65">Lyrics aren’t available for this track.</p>
        ) : (
          <>
            <p className="mb-4 text-[10px] font-semibold uppercase tracking-[0.16em] text-white/50">Plain lyrics</p>
            <p className="select-text whitespace-pre-wrap break-words border-l-2 border-primary/30 pl-4 font-display text-[22px] leading-relaxed text-ink">{lyrics.text}</p>
            {lyrics.credit && <p className="mt-6 text-xs text-white/50">{lyrics.credit}</p>}
          </>
          )}
        </div>
      )}
    </article>
  )
}
