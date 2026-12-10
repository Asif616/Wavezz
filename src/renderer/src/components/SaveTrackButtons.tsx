import { FolderPlus, Heart } from 'lucide-react'
import type { Track } from '@shared/types'
import { cn } from '../lib/format'
import { useLikesStore } from '../store/likesStore'
import { usePlaylistStore } from '../store/playlistStore'

const sizes = {
  small: { button: 'size-7', icon: 14 },
  medium: { button: 'size-8', icon: 15 },
  large: { button: 'size-9', icon: 16 }
} as const

interface SaveTrackButtonProps {
  track: Track
  size?: keyof typeof sizes
}

export function LikeButton({ track, size = 'medium' }: SaveTrackButtonProps) {
  const liked = useLikesStore((s) => s.tracks.some((item) => item.id === track.id))
  const disabled = useLikesStore((s) => !s.ready || s.pending.includes(track.id))
  const toggle = useLikesStore((s) => s.toggle)
  return (
    <button type="button" className={cn('icon-btn shrink-0', sizes[size].button, liked && 'bg-primary/10 text-primary hover:text-primary')}
      aria-label="Like song" aria-pressed={liked} title={liked ? 'Remove from Liked Songs' : 'Add to Liked Songs'}
      disabled={disabled} onClick={() => void toggle(track)}>
      <Heart size={sizes[size].icon} fill={liked ? 'currentColor' : 'none'} aria-hidden="true" />
    </button>
  )
}

export function AddToPlaylistButton({ track, size = 'medium' }: SaveTrackButtonProps) {
  const setDialog = usePlaylistStore((s) => s.setDialog)
  return (
    <button type="button" className={cn('icon-btn shrink-0', sizes[size].button)}
      aria-label="Add to playlist" title="Add to playlist"
      onClick={() => setDialog({ mode: 'pick', track })}>
      <FolderPlus size={sizes[size].icon} aria-hidden="true" />
    </button>
  )
}
