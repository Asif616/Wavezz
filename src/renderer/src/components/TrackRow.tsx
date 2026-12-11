import { HardDriveDownload, Play } from 'lucide-react'
import type { Track } from '@shared/types'
import { usePlayerStore } from '../store/playerStore'
import { useIsCached } from '../store/cacheStore'
import { cn, formatTime, formatTrackDuration } from '../lib/format'
import { Artwork } from './Artwork'
import { Equalizer } from './Equalizer'
import { TrackMenu } from './TrackMenu'

interface TrackRowProps {
  track: Track
  index: number
  list?: Track[]
  onPlay?: () => void
  onRemove?: () => void
  removeLabel?: string
  showAlbum?: boolean
  hideArtwork?: boolean
  className?: string
}

export function TrackRow({
  track,
  index,
  list,
  onPlay,
  onRemove,
  removeLabel,
  showAlbum = true,
  hideArtwork = false,
  className
}: TrackRowProps) {
  const current = usePlayerStore((s) => s.current)
  const isPlaying = usePlayerStore((s) => s.isPlaying)
  const playTrack = usePlayerStore((s) => s.playTrack)
  const cached = useIsCached(track.id)

  const active = current?.id === track.id
  const activate = onPlay ?? (() => playTrack(track, list, index))

  return (
    <div
      role="button"
      tabIndex={0}
      data-testid="track-row"
      data-track-id={track.id}
      onClick={activate}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return
        if (event.key === 'Enter') {
          event.preventDefault()
          activate()
        }
      }}
      className={cn(
        'group grid cursor-pointer grid-cols-[28px_minmax(0,1fr)_auto] items-center gap-3 rounded-xl px-3 py-2 transition-colors duration-150 hover:bg-white/[0.05] focus-visible:bg-white/[0.06] focus-visible:outline-none sm:grid-cols-[28px_minmax(0,1fr)_minmax(0,0.55fr)_auto_auto]',
        active && 'bg-white/[0.045]',
        className
      )}
    >
      <div className="grid h-7 w-7 place-items-center justify-self-center text-xs tabular-nums text-white/35">
        {active ? (
          isPlaying ? (
            <Equalizer />
          ) : (
            <span className="text-primary">●</span>
          )
        ) : (
          <>
            <span className="group-hover:hidden">{String(index + 1).padStart(2, '0')}</span>
            <Play size={14} className="hidden text-white group-hover:block" fill="currentColor" />
          </>
        )}
      </div>

      <div className="flex min-w-0 items-center gap-3">
        {!hideArtwork && <Artwork src={track.thumbnail} alt="" className="h-10 w-10" rounded="rounded-lg" iconSize={16} />}
        <div className="min-w-0">
          <p className={cn('truncate text-[13.5px] font-medium', active ? 'text-primary' : 'text-white/90')}>
            {track.title}
          </p>
          <p className="mt-0.5 truncate text-[11.5px] text-white/45">{track.artists.join(', ')}</p>
        </div>
      </div>

      <div className="hidden min-w-0 md:block">
        {showAlbum && track.album?.name ? (
          <p className="truncate text-[12px] text-white/38">{track.album.name}</p>
        ) : null}
      </div>

      <span className="flex items-center gap-1.5 pr-1 text-[12px] tabular-nums text-white/40">
        {cached && (
          <span title="Cached on this device" aria-label="Cached on this device" role="img" className="text-emerald-300/90">
            <HardDriveDownload size={13} aria-hidden="true" />
          </span>
        )}
        {formatTrackDuration(track.duration)}
      </span>

      <div className="flex items-center justify-end">
        <TrackMenu track={track} onRemove={onRemove} removeLabel={removeLabel} />
      </div>
    </div>
  )
}
