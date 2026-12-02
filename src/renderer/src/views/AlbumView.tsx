import { useEffect, useState } from 'react'
import { ArrowLeft, Play, Shuffle } from 'lucide-react'
import type { AlbumDetail } from '@shared/types'
import { usePlayerStore } from '../store/playerStore'
import { useUiStore } from '../store/uiStore'
import { friendlyMessage } from '../lib/errors'
import { Artwork } from '../components/Artwork'
import { TrackRow } from '../components/TrackRow'
import { ErrorState } from '../components/EmptyState'
import { TrackListSkeleton } from '../components/Skeletons'

export function AlbumView({ id }: { id: string }) {
  const back = useUiStore((s) => s.back)
  const openSearch = useUiStore((s) => s.openSearch)
  const playContext = usePlayerStore((s) => s.playContext)
  const toggleShuffle = usePlayerStore((s) => s.toggleShuffle)
  const shuffle = usePlayerStore((s) => s.shuffle)

  const [album, setAlbum] = useState<AlbumDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    window.wavezz
      .album(id)
      .then((value) => {
        if (cancelled) return
        setAlbum(value)
        setLoading(false)
      })
      .catch((err) => {
        if (cancelled) return
        setError(friendlyMessage(err))
        setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [id, reloadKey])

  const playAll = (): void => {
    if (!album?.tracks.length) return
    playContext(album.tracks, 0)
  }

  const playShuffled = (): void => {
    if (!album?.tracks.length) return
    if (!shuffle) toggleShuffle()
    playContext(album.tracks, 0)
  }

  return (
    <div className="relative isolate mx-auto w-full max-w-[1280px] px-7 pb-14 pt-6 lg:px-9">
      <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-80 bg-linear-to-b from-primary/10 to-transparent" />
      <button onClick={back} className="mb-6 flex items-center gap-1.5 text-[11.5px] text-white/35 transition-colors hover:text-white/75">
        <ArrowLeft size={14} /> Back
      </button>

      {loading && (
        <div className="space-y-8 animate-fade">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-end">
            <div className="skeleton h-[200px] w-[200px] rounded-2xl" />
            <div className="flex-1 space-y-3">
              <div className="skeleton h-3 w-16 rounded" />
              <div className="skeleton h-10 w-2/3 rounded" />
              <div className="skeleton h-3 w-40 rounded" />
            </div>
          </div>
          <TrackListSkeleton rows={8} />
        </div>
      )}

      {!loading && error && (
        <div className="panel">
          <ErrorState message={error} onRetry={() => setReloadKey((k) => k + 1)} />
        </div>
      )}

      {!loading && !error && album && (
        <div className="animate-in">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-end">
            <Artwork
              src={album.thumbnail}
              className="h-[190px] w-[190px] shadow-2xl shadow-black/50 sm:h-[210px] sm:w-[210px]"
              rounded="rounded-2xl"
              iconSize={40}
            />
            <div className="min-w-0 pb-1">
              <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-white/30">Album</p>
              <h1 className="font-display text-[34px] font-semibold leading-[1.05] tracking-[-0.025em] text-white sm:text-[42px]">
                {album.title}
              </h1>
              <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-[12px] text-white/45">
                {album.artists.map((artist, index) => (
                  <span key={artist} className="flex items-center gap-2">
                    {index > 0 && <span className="text-white/20">·</span>}
                    <button onClick={() => openSearch(artist)} className="transition-colors hover:text-primary">
                      {artist}
                    </button>
                  </span>
                ))}
                {album.year && <span className="text-white/20">·</span>}
                {album.year && <span>{album.year}</span>}
                <span className="text-white/20">·</span>
                <span>
                  {album.tracks.length} {album.tracks.length === 1 ? 'song' : 'songs'}
                </span>
              </div>

              <div className="mt-6 flex items-center gap-2.5">
                <button onClick={playAll} className="btn-primary" disabled={album.tracks.length === 0}>
                  <Play size={15} fill="currentColor" /> Play album
                </button>
                <button onClick={playShuffled} className="btn-ghost" disabled={album.tracks.length === 0}>
                  <Shuffle size={14} /> Shuffle
                </button>
              </div>
            </div>
          </div>

          <div className="mt-9 border-t border-white/[0.06] pt-3">
            {album.tracks.length === 0 ? (
              <p className="py-10 text-center text-[12px] text-white/35">No playable tracks in this album.</p>
            ) : (
              album.tracks.map((track, index) => (
                <TrackRow
                  key={`${track.id}-${index}`}
                  track={track}
                  index={index}
                  list={album.tracks}
                  showAlbum={false}
                  hideArtwork
                />
              ))
            )}
          </div>
        </div>
      )}
    </div>
  )
}
