import { useEffect, useState } from 'react'
import { ArrowLeft, Play, Shuffle } from 'lucide-react'
import type { ArtistDetail } from '@shared/types'
import { usePlayerStore } from '../store/playerStore'
import { useUiStore } from '../store/uiStore'
import { friendlyMessage } from '../lib/errors'
import { Artwork } from '../components/Artwork'
import { AlbumCard } from '../components/AlbumCard'
import { TrackRow } from '../components/TrackRow'
import { ErrorState } from '../components/EmptyState'
import { TrackListSkeleton } from '../components/Skeletons'

export function ArtistView({ id }: { id: string }) {
  const back = useUiStore((s) => s.back)
  const playContext = usePlayerStore((s) => s.playContext)
  const toggleShuffle = usePlayerStore((s) => s.toggleShuffle)
  const shuffle = usePlayerStore((s) => s.shuffle)

  const [artist, setArtist] = useState<ArtistDetail | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    window.wavezz
      .artist(id)
      .then((value) => {
        if (cancelled) return
        setArtist(value)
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
    if (!artist?.topSongs.length) return
    playContext(artist.topSongs, 0)
  }

  const playShuffled = (): void => {
    if (!artist?.topSongs.length) return
    if (!shuffle) toggleShuffle()
    playContext(artist.topSongs, 0)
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
            <div className="skeleton h-[200px] w-[200px] rounded-full" />
            <div className="flex-1 space-y-3">
              <div className="skeleton h-3 w-16 rounded" />
              <div className="skeleton h-10 w-1/2 rounded" />
              <div className="skeleton h-3 w-40 rounded" />
            </div>
          </div>
          <TrackListSkeleton rows={6} />
        </div>
      )}

      {!loading && error && (
        <div className="panel">
          <ErrorState message={error} onRetry={() => setReloadKey((k) => k + 1)} />
        </div>
      )}

      {!loading && !error && artist && (
        <div className="animate-in">
          <div className="flex flex-col gap-6 sm:flex-row sm:items-end">
            <Artwork
              src={artist.thumbnail}
              className="h-[190px] w-[190px] shadow-2xl shadow-black/50 sm:h-[210px] sm:w-[210px]"
              rounded="rounded-full"
              iconSize={40}
            />
            <div className="min-w-0 pb-1">
              <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-white/30">Artist</p>
              <h1 className="font-display text-[34px] font-semibold leading-[1.05] tracking-[-0.025em] text-white sm:text-[44px]">
                {artist.name}
              </h1>
              {artist.subscribers && (
                <p className="mt-2.5 text-[12px] text-white/40">{artist.subscribers} monthly listeners</p>
              )}

              <div className="mt-6 flex items-center gap-2.5">
                <button onClick={playAll} className="btn-primary" disabled={artist.topSongs.length === 0}>
                  <Play size={15} fill="currentColor" /> Play top songs
                </button>
                <button onClick={playShuffled} className="btn-ghost" disabled={artist.topSongs.length === 0}>
                  <Shuffle size={14} /> Shuffle
                </button>
              </div>
            </div>
          </div>

          {artist.topSongs.length > 0 && (
            <section className="mt-10">
              <h2 className="mb-3 font-display text-[17px] font-semibold text-white/85">Top songs</h2>
              <div className="panel border-0 bg-transparent">
                {artist.topSongs.map((track, index) => (
                  <TrackRow key={`${track.id}-${index}`} track={track} index={index} list={artist.topSongs} showAlbum />
                ))}
              </div>
            </section>
          )}

          {artist.albums.length > 0 && (
            <section className="mt-10">
              <h2 className="mb-4 font-display text-[17px] font-semibold text-white/85">Albums & singles</h2>
              <div className="grid grid-cols-2 gap-x-4 gap-y-7 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                {artist.albums.map((album) => (
                  <AlbumCard key={album.id} album={album} />
                ))}
              </div>
            </section>
          )}
        </div>
      )}
    </div>
  )
}
