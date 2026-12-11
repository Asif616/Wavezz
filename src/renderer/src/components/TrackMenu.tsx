import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Disc3, FolderPlus, HardDriveDownload, ListEnd, ListPlus, MoreHorizontal, Play, Trash2 } from 'lucide-react'
import type { Track } from '@shared/types'
import { usePlayerStore } from '../store/playerStore'
import { useUiStore } from '../store/uiStore'
import { usePlaylistStore } from '../store/playlistStore'
import { useCacheStore } from '../store/cacheStore'

interface TrackMenuProps {
  track: Track
  onRemove?: () => void
  removeLabel?: string
  className?: string
}

export function TrackMenu({ track, onRemove, removeLabel = 'Remove from queue', className }: TrackMenuProps) {
  const cached = useCacheStore((s) => s.entries.some((entry) => entry.track.id === track.id))
  const cacheEnabled = usePlayerStore((s) => s.cacheEnabled)
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null)
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const close = (event: MouseEvent): void => {
      const target = event.target as Node
      if (ref.current?.contains(target) || menuRef.current?.contains(target)) return
      setOpen(false)
    }
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setOpen(false)
    }
    window.addEventListener('mousedown', close)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', close)
      window.removeEventListener('keydown', onKey)
    }
  }, [open])

  const toggle = (event: React.MouseEvent): void => {
    event.stopPropagation()
    const rect = event.currentTarget.getBoundingClientRect()
    const width = 196
    const height = (onRemove ? 300 : 248) + 44
    setPosition({
      left: Math.min(Math.max(8, rect.right - width), window.innerWidth - width - 8),
      top: Math.max(8, Math.min(rect.bottom + 6, window.innerHeight - height - 8))
    })
    setOpen((v) => !v)
  }

  return (
    <>
      <button
        ref={ref}
        onClick={toggle}
        className={`icon-btn h-8 w-8 ${className ?? ''}`}
        aria-label="More options"
        title="More options"
      >
        <MoreHorizontal size={17} />
      </button>

      {open &&
        position &&
        createPortal(
          <div
            ref={menuRef}
            className="fixed z-[120] max-h-[80vh] w-[196px] overflow-y-auto rounded-xl border border-white/10 bg-[#1a1722]/98 p-1.5 shadow-2xl shadow-black/60 backdrop-blur-2xl animate-fade"
            style={{ left: position.left, top: position.top }}
            onClick={(event) => event.stopPropagation()}
          >
            <MenuItem
              icon={<Play size={14} />}
              label="Play now"
              onClick={() => {
                setOpen(false)
                usePlayerStore.getState().playTrack(track)
              }}
            />
            <MenuItem
              icon={<ListEnd size={14} />}
              label="Play next"
              onClick={() => {
                setOpen(false)
                usePlayerStore.getState().playNext(track)
                useUiStore.getState().toast('Will play next')
              }}
            />
            <MenuItem
              icon={<ListPlus size={14} />}
              label="Add to queue"
              onClick={() => {
                setOpen(false)
                const player = usePlayerStore.getState()
                if (player.queue.some((t) => t.id === track.id)) {
                  useUiStore.getState().toast('Already in queue')
                  return
                }
                player.addToQueue(track)
                useUiStore.getState().toast(player.current ? 'Added to queue' : 'Playing now')
              }}
            />
            {cached ? (
              <MenuItem icon={<Trash2 size={14} />} label="Remove from cache" onClick={() => {
                setOpen(false)
                void useCacheStore.getState().remove(track.id)
              }} />
            ) : (
              <MenuItem icon={<HardDriveDownload size={14} />} label="Cache song" onClick={() => {
                setOpen(false)
                if (!cacheEnabled) {
                  useUiStore.getState().toast('Caching is off — turn it on in Settings', 'info')
                  return
                }
                void useCacheStore.getState().ensure(track).then(() => {
                  useUiStore.getState().toast('Song cached for offline playback', 'success')
                })
              }} />
            )}
            <MenuItem icon={<FolderPlus size={14} />} label="Add to playlist" onClick={() => {
              setOpen(false)
              usePlaylistStore.getState().setDialog({ mode: 'pick', track })
            }} />
            {track.album?.id && (
              <MenuItem
                icon={<Disc3 size={14} />}
                label="Go to album"
                onClick={() => {
                  setOpen(false)
                  useUiStore.getState().go({ name: 'album', id: track.album!.id! })
                }}
              />
            )}
            {onRemove && (
              <>
                <div className="my-1 h-px bg-white/[0.07]" />
                <MenuItem
                  icon={<Trash2 size={14} />}
                  label={removeLabel}
                  danger
                  onClick={() => {
                    setOpen(false)
                    onRemove()
                  }}
                />
              </>
            )}
          </div>,
          document.body
        )}
    </>
  )
}

function MenuItem({
  icon,
  label,
  onClick,
  danger
}: {
  icon: React.ReactNode
  label: string
  onClick: () => void
  danger?: boolean
}) {
  return (
    <button
      onClick={onClick}
      className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[12.5px] transition-colors ${
        danger ? 'text-red-300/90 hover:bg-red-400/10' : 'text-white/70 hover:bg-white/[0.07] hover:text-white'
      }`}
    >
      <span className="text-white/40">{icon}</span>
      {label}
    </button>
  )
}
