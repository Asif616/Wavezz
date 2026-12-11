import { useEffect, useState } from 'react'
import { ArrowDown, ArrowLeft, ArrowUp, PencilLine, Play, Plus, Shuffle, Trash2 } from 'lucide-react'
import type { Playlist } from '@shared/types'
import { PlaylistCover } from '../components/PlaylistCover'
import { LikedSongsCover } from '../components/LikedSongsCover'
import { CachedSongsCover } from '../components/CachedSongsCover'
import { LikeButton } from '../components/SaveTrackButtons'
import { TrackRow } from '../components/TrackRow'
import { Spinner } from '../components/Spinner'
import { friendlyMessage } from '../lib/errors'
import { usePlayerStore } from '../store/playerStore'
import { useLikesStore } from '../store/likesStore'
import { useCacheStore } from '../store/cacheStore'
import { usePlaylistStore } from '../store/playlistStore'
import { formatBytes } from '../lib/format'
import { useUiStore } from '../store/uiStore'

const songCount = (n: number): string => `${n} ${n === 1 ? 'song' : 'songs'}`

export function LibraryView() {
  const items = usePlaylistStore((s) => s.items)
  const error = usePlaylistStore((s) => s.error)
  const likes = useLikesStore((s) => s.tracks.length)
  const cachedEntries = useCacheStore((s) => s.entries)
  const cachedBytes = cachedEntries.reduce((sum, entry) => sum + entry.bytes, 0)
  const setDialog = usePlaylistStore((s) => s.setDialog)
  const go = useUiStore((s) => s.go)
  return (
    <div className="mx-auto w-full max-w-[1280px] px-7 py-8 lg:px-9">
      <header className="mb-7 flex items-center justify-between gap-4">
        <h1 className="font-display text-4xl font-semibold">Library</h1>
        <button className="btn-primary" onClick={() => setDialog({ mode: 'create' })}><Plus size={16} /> New playlist</button>
      </header>
      <section aria-labelledby="library-collection" className="mb-8">
        <h2 id="library-collection" className="mb-3 font-display text-lg font-semibold text-white/85">Library</h2>
        <div className="grid max-w-3xl gap-3 sm:grid-cols-2">
          <button onClick={() => go({ name: 'liked' })} className="panel flex w-full items-center gap-4 p-3 text-left hover:bg-white/[0.065]">
            <LikedSongsCover className="size-16 rounded-lg" />
            <span>
              <span className="block text-sm font-semibold">Liked Songs</span>
              <span className="mt-1 block text-xs text-white/45">{songCount(likes)}</span>
            </span>
          </button>
          <button onClick={() => go({ name: 'cached' })} className="panel flex w-full items-center gap-4 p-3 text-left hover:bg-white/[0.065]">
            <CachedSongsCover className="size-16 rounded-lg" />
            <span>
              <span className="block text-sm font-semibold">Cached Songs</span>
              <span className="mt-1 block text-xs text-white/45">{songCount(cachedEntries.length)} · {formatBytes(cachedBytes)}</span>
            </span>
          </button>
        </div>
      </section>
      <h2 className="mb-3 font-display text-lg font-semibold text-white/85">Playlists</h2>
      {error ? <p role="alert" className="text-sm text-red-200">{error}</p> : items.length ? (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(155px,1fr))] gap-4">
          {items.map((item) => (
            <button key={item.id} onClick={() => go({ name: 'playlist', id: item.id })} className="panel min-w-0 p-3 text-left transition-colors hover:bg-white/[0.065]">
              <PlaylistCover thumbnails={item.thumbnails} className="aspect-square w-full rounded-xl" />
              <p className="mt-3 truncate text-sm font-semibold">{item.name}</p>
              <p className="mt-1 text-xs text-white/45">{songCount(item.trackCount)}</p>
            </button>
          ))}
        </div>
      ) : <p className="panel p-6 text-sm text-white/55">Create a playlist, then use a song’s menu to add it.</p>}
    </div>
  )
}

export function LikedSongsView() {
  const tracks = useLikesStore((s) => s.tracks)
  const loading = useLikesStore((s) => s.loading)
  const error = useLikesStore((s) => s.error)
  const load = useLikesStore((s) => s.load)
  const go = useUiStore((s) => s.go)
  const playContext = usePlayerStore((s) => s.playContext)

  return (
    <div className="mx-auto w-full max-w-[1280px] px-7 pb-14 pt-6 lg:px-9">
      <button onClick={() => go({ name: 'library' })} className="mb-6 flex items-center gap-2 text-xs text-white/55 hover:text-primary"><ArrowLeft size={14} /> Library</button>
      <header className="flex flex-wrap items-end gap-6">
        <LikedSongsCover className="size-36 rounded-2xl shadow-xl shadow-black/40" />
        <div className="min-w-0 flex-1">
          <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-primary/75">Your library</p>
          <h1 className="font-display text-4xl font-semibold">Liked Songs</h1>
          <p className="mt-2 text-xs text-white/50">{songCount(tracks.length)}</p>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button disabled={!tracks.length} onClick={() => playContext(tracks, 0, false)} className="btn-primary"><Play size={15} fill="currentColor" /> Play liked songs</button>
            <button disabled={!tracks.length} onClick={() => playContext(tracks, Math.floor(Math.random() * tracks.length), true)} className="btn-ghost"><Shuffle size={15} /> Shuffle</button>
          </div>
        </div>
      </header>
      <div className="mt-8 border-t border-white/[0.08] pt-3">
        {loading ? <p role="status" className="flex items-center gap-2 text-sm text-white/55"><Spinner size={16} /> Loading liked songs…</p> :
          error ? <div className="flex items-center gap-3"><p role="alert" className="text-sm text-red-200">{error}</p><button className="btn-ghost" onClick={() => void load()}>Try again</button></div> :
          !tracks.length ? <p className="py-8 text-center text-sm text-white/55">Select the heart next to a playing song to save it here.</p> :
          tracks.map((track, index) => (
            <div key={track.id} className="flex items-center gap-2">
              <TrackRow track={track} index={index} list={tracks} className="min-w-0 flex-1" />
              <LikeButton track={track} />
            </div>
          ))}
      </div>
    </div>
  )
}

export function CachedSongsView() {
  const entries = useCacheStore((s) => s.entries)
  const loading = useCacheStore((s) => s.loading)
  const error = useCacheStore((s) => s.error)
  const load = useCacheStore((s) => s.load)
  const remove = useCacheStore((s) => s.remove)
  const clear = useCacheStore((s) => s.clear)
  const pending = useCacheStore((s) => s.pending)
  const go = useUiStore((s) => s.go)
  const playContext = usePlayerStore((s) => s.playContext)
  const [confirmClear, setConfirmClear] = useState(false)

  const tracks = entries.map((entry) => entry.track)
  const totalBytes = entries.reduce((sum, entry) => sum + entry.bytes, 0)

  return (
    <div className="mx-auto w-full max-w-[1280px] px-7 pb-14 pt-6 lg:px-9">
      <button onClick={() => go({ name: 'library' })} className="mb-6 flex items-center gap-2 text-xs text-white/55 hover:text-primary"><ArrowLeft size={14} /> Library</button>
      <header className="flex flex-wrap items-end gap-6">
        <CachedSongsCover className="size-36 rounded-2xl shadow-xl shadow-black/40" />
        <div className="min-w-0 flex-1">
          <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-emerald-200/75">Your library</p>
          <h1 className="font-display text-4xl font-semibold">Cached Songs</h1>
          <p className="mt-2 text-xs text-white/50">{songCount(tracks.length)} · {formatBytes(totalBytes)} on this device</p>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button disabled={!tracks.length} onClick={() => playContext(tracks, 0, false)} className="btn-primary"><Play size={15} fill="currentColor" /> Play cached songs</button>
            <button disabled={!tracks.length} onClick={() => playContext(tracks, Math.floor(Math.random() * tracks.length), true)} className="btn-ghost"><Shuffle size={15} /> Shuffle</button>
            {tracks.length > 0 && !confirmClear && (
              <button className="btn-ghost" onClick={() => setConfirmClear(true)}><Trash2 size={14} aria-hidden="true" /> Clear cache</button>
            )}
            {confirmClear && (
              <>
                <span className="text-xs text-white/60">Remove all {tracks.length} cached {tracks.length === 1 ? 'song' : 'songs'}?</span>
                <button className="btn-ghost" onClick={() => { setConfirmClear(false); void clear() }}>Yes, clear</button>
                <button className="btn-ghost" onClick={() => setConfirmClear(false)}>Cancel</button>
              </>
            )}
          </div>
        </div>
      </header>
      <div className="mt-8 border-t border-white/[0.08] pt-3">
        {loading && !entries.length ? <p role="status" className="flex items-center gap-2 text-sm text-white/55"><Spinner size={16} /> Loading cached songs…</p> :
          error ? <div className="flex items-center gap-3"><p role="alert" className="text-sm text-red-200">{error}</p><button className="btn-ghost" onClick={() => void load(true)}>Try again</button></div> :
          !tracks.length ? <p className="py-8 text-center text-sm text-white/55">Songs you play will be saved here so they start instantly next time.</p> :
          tracks.map((track, index) => (
            <div key={track.id} className="flex items-center gap-2">
              <TrackRow track={track} index={index} list={tracks} className="min-w-0 flex-1" />
              <button className="icon-btn h-7 w-7 shrink-0" aria-label={`Remove ${track.title} from cache`} title="Remove from cache"
                disabled={pending.includes(track.id)} onClick={() => void remove(track.id)}>
                <Trash2 size={14} aria-hidden="true" />
              </button>
            </div>
          ))}
      </div>
    </div>
  )
}

export function PlaylistView({ id }: { id: string }) {
  const revision = usePlaylistStore((s) => s.revision)
  const changed = usePlaylistStore((s) => s.changed)
  const setDialog = usePlaylistStore((s) => s.setDialog)
  const go = useUiStore((s) => s.go)
  const toast = useUiStore((s) => s.toast)
  const playContext = usePlayerStore((s) => s.playContext)
  const [playlist, setPlaylist] = useState<Playlist | null>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    let active = true
    window.wavezz.playlists.get(id).then((data) => {
      if (active) {
        setError('')
        setPlaylist(data)
      }
    }).catch((err) => {
      if (active) setError(friendlyMessage(err))
    })
    return () => { active = false }
  }, [id, revision])

  const edit = async (run: () => Promise<Playlist>): Promise<void> => {
    if (busy) return
    setBusy(true)
    try {
      const result = await run()
      setPlaylist(result)
      changed()
    } catch (err) {
      toast(friendlyMessage(err), 'error')
    } finally {
      setBusy(false)
    }
  }

  const tracks = playlist?.tracks ?? []
  const thumbnails = [...new Set(tracks.flatMap((track) => track.thumbnail ? [track.thumbnail] : []))].slice(0, 4)
  return (
    <div className="mx-auto w-full max-w-[1280px] px-7 pb-14 pt-6 lg:px-9">
      <button onClick={() => go({ name: 'library' })} className="mb-6 flex items-center gap-2 text-xs text-white/55 hover:text-primary"><ArrowLeft size={14} /> Library</button>
      {error ? <p role="alert" className="text-sm text-red-200">{error}</p> : playlist === undefined ? (
        <div role="status" className="flex items-center gap-2 text-sm text-white/55"><Spinner size={16} /> Loading playlist…</div>
      ) : !playlist ? <p>This playlist no longer exists.</p> : (
        <>
          <header className="flex flex-wrap items-end gap-6">
            <PlaylistCover thumbnails={thumbnails} className="h-36 w-36 rounded-2xl shadow-xl shadow-black/40" />
            <div className="min-w-0 flex-1">
              <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-primary/75">Local playlist</p>
              <h1 className="break-words font-display text-4xl font-semibold">{playlist.name}</h1>
              <p className="mt-2 text-xs text-white/50">{songCount(tracks.length)}</p>
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <button disabled={!tracks.length} onClick={() => playContext(tracks, 0, false)} className="btn-primary"><Play size={15} fill="currentColor" /> Play playlist</button>
                <button disabled={!tracks.length} onClick={() => playContext(tracks, Math.floor(Math.random() * tracks.length), true)} className="btn-ghost"><Shuffle size={15} /> Shuffle</button>
                 <button className="btn-ghost" onClick={() => setDialog({ mode: 'rename', id, name: playlist.name })}><PencilLine size={14} aria-hidden="true" /> Rename</button>
                 <button className="btn-ghost" onClick={() => setDialog({ mode: 'delete', id, name: playlist.name })}><Trash2 size={14} aria-hidden="true" /> Delete</button>
              </div>
            </div>
          </header>
          <div className="mt-8 border-t border-white/[0.08] pt-3">
            {!tracks.length && <p className="py-8 text-center text-sm text-white/55">Use a song’s menu to add it to this playlist.</p>}
            {tracks.map((track, index) => (
              <div key={track.id} className="flex items-center gap-1">
                <TrackRow track={track} index={index} list={tracks} className="min-w-0 flex-1"
                  removeLabel="Remove from playlist" onRemove={() => void edit(() => window.wavezz.playlists.remove(id, track.id))} />
                <button className="icon-btn h-7 w-7 shrink-0" aria-label={`Move ${track.title} up`} disabled={busy || index === 0}
                  onClick={() => void edit(() => window.wavezz.playlists.move(id, track.id, -1))}><ArrowUp size={14} /></button>
                <button className="icon-btn h-7 w-7 shrink-0" aria-label={`Move ${track.title} down`} disabled={busy || index === tracks.length - 1}
                  onClick={() => void edit(() => window.wavezz.playlists.move(id, track.id, 1))}><ArrowDown size={14} /></button>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  )
}
