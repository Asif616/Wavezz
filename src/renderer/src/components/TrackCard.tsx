import { Play } from 'lucide-react'
import type { Track } from '@shared/types'
import { usePlayerStore } from '../store/playerStore'
import { Artwork } from './Artwork'
import { Equalizer } from './Equalizer'
import { cn } from '../lib/format'

interface TrackCardProps {
  track: Track
  list: Track[]
  index: number
  width?: string
  onPlay?: () => void
}

export function TrackCard({ track, list, index, width = 'w-[148px]', onPlay }: TrackCardProps) {
  const current = usePlayerStore((s) => s.current)
  const isPlaying = usePlayerStore((s) => s.isPlaying)
  const playTrack = usePlayerStore((s) => s.playTrack)
  const active = current?.id === track.id

  return (
    <button
      onClick={onPlay ?? (() => playTrack(track, list, index))}
      className={cn('group shrink-0 text-left', width)}
      title={`${track.title} — ${track.artists.join(', ')}`}
    >
      <div className="relative aspect-square overflow-hidden rounded-xl bg-white/[0.04]">
        <Artwork src={track.thumbnail} alt="" className="h-full w-full" rounded="rounded-xl" iconSize={26} />
        <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-transparent opacity-0 transition-opacity duration-200 group-hover:opacity-100" />
        <span className="absolute bottom-2.5 right-2.5 grid h-9 w-9 translate-y-1.5 place-items-center rounded-full bg-primary text-[#16121f] opacity-0 shadow-xl shadow-black/40 transition-all duration-200 group-hover:translate-y-0 group-hover:opacity-100">
          <Play size={15} fill="currentColor" className="ml-0.5" />
        </span>
        {active && (
          <span className="absolute left-2.5 top-2.5 grid h-7 w-7 place-items-center rounded-full bg-black/55 backdrop-blur">
            {isPlaying ? <Equalizer /> : <span className="h-2 w-2 rounded-full bg-primary" />}
          </span>
        )}
      </div>
      <p className={cn('mt-2.5 line-clamp-2 min-h-[2.75em] text-[12.5px] font-medium leading-snug', active ? 'text-primary' : 'text-white/88')}>
        {track.title}
      </p>
      <p className="mt-1 truncate text-[11px] text-white/38">{track.artists.join(', ')}</p>
    </button>
  )
}
