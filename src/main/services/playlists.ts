import { randomUUID } from 'node:crypto'
import { closeSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import type { Playlist, PlaylistSummary, Track } from '../../shared/types'

function nameOf(value: unknown): string {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 80) {
    throw new Error('Enter a playlist name between 1 and 80 characters.')
  }
  return value.trim()
}

export function trackOf(value: unknown): Track {
  const t = value as Partial<Track> | null
  if (!t || typeof t.id !== 'string' || !/^[A-Za-z0-9_-]{6,20}$/.test(t.id) ||
    typeof t.title !== 'string' || !t.title.trim() || t.title.length > 500 ||
    !Array.isArray(t.artists) || t.artists.length > 30 ||
    !t.artists.every((a) => typeof a === 'string' && a.length <= 250) ||
    typeof t.duration !== 'number' || !Number.isFinite(t.duration) || t.duration < 0) {
    throw new Error('This track could not be saved.')
  }
  const track: Track = { id: t.id, title: t.title, artists: t.artists, duration: t.duration }
  if (typeof t.thumbnail === 'string' && /^https:\/\/[^\s]+$/i.test(t.thumbnail) && t.thumbnail.length <= 2048) {
    track.thumbnail = t.thumbnail
  }
  if (typeof t.album?.name === 'string' && t.album.name.length <= 500) {
    track.album = { name: t.album.name }
    if (typeof t.album.id === 'string' && /^[A-Za-z0-9_-]{6,60}$/.test(t.album.id)) track.album.id = t.album.id
  }
  return track
}

export function writeAtomic(path: string, contents: string): void {
  const temp = `${path}.${randomUUID()}.tmp`
  try {
    const fd = openSync(temp, 'wx')
    try {
      writeFileSync(fd, contents, 'utf8')
      fsyncSync(fd)
    } finally {
      closeSync(fd)
    }
    renameSync(temp, path)
  } finally {
    try { rmSync(temp, { force: true }) } catch { /* preserve the original error */ }
  }
}

function readLibrary(path: string): Playlist[] | null {
  let raw: string
  try {
    raw = readFileSync(path, 'utf8')
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw err
  }
  const file = JSON.parse(raw) as { version?: number; playlists?: Playlist[] } | null
  if (!file || file.version !== 1 || !Array.isArray(file.playlists)) throw new Error('Invalid playlist library.')
  return file.playlists.map((p) => {
    if (!p || typeof p.id !== 'string' || !Number.isFinite(p.createdAt) ||
      !Number.isFinite(p.updatedAt) || !Array.isArray(p.tracks)) throw new Error('Invalid playlist.')
    return { id: p.id, name: nameOf(p.name), createdAt: p.createdAt, updatedAt: p.updatedAt, tracks: p.tracks.map(trackOf) }
  })
}

export function createPlaylistLibrary(path: string) {
  const backup = `${path}.bak`
  let data: Playlist[] | undefined
  const encode = (playlists: Playlist[]): string => JSON.stringify({ version: 1, playlists }, null, 2)

  function load(): Playlist[] {
    if (data) return data
    try {
      return (data = readLibrary(path) ?? readLibrary(backup) ?? [])
    } catch {
      try {
        const recovered = readLibrary(backup)
        if (recovered) return (data = recovered)
      } catch { /* leave both files intact */ }
      throw new Error('Could not read saved playlists. The library files were not changed.')
    }
  }

  function save(next: Playlist[]): void {
    try {
      mkdirSync(dirname(path), { recursive: true })
      writeAtomic(backup, encode(load()))
      writeAtomic(path, encode(next))
      data = next
    } catch {
      throw new Error('Could not save playlists. Check that the app data folder is writable.')
    }
  }

  function edit(id: string, update: (playlist: Playlist) => Playlist | null): Playlist {
    const library = load()
    const previous = library.find((p) => p.id === id)
    if (!previous) throw new Error('This playlist no longer exists.')
    const result = update(previous)
    if (!result) return previous
    const next = { ...result, updatedAt: Date.now() }
    save(library.map((p) => p.id === id ? next : p))
    return next
  }

  return {
    list: (): PlaylistSummary[] => load().map(({ id, name, tracks }) => ({
      id, name, trackCount: tracks.length,
      thumbnails: [...new Set(tracks.flatMap((track) => track.thumbnail ? [track.thumbnail] : []))].slice(0, 4)
    })),
    get: (id: string): Playlist | null => load().find((p) => p.id === id) ?? null,
    create(name: unknown, track?: unknown): Playlist {
      const now = Date.now()
      const playlist = {
        id: randomUUID(), name: nameOf(name), createdAt: now, updatedAt: now,
        tracks: track === undefined ? [] : [trackOf(track)]
      }
      save([...load(), playlist])
      return playlist
    },
    rename: (id: string, value: unknown): Playlist => edit(id, (p) => ({ ...p, name: nameOf(value) })),
    delete(id: string): void {
      const library = load()
      if (library.some((p) => p.id === id)) save(library.filter((p) => p.id !== id))
    },
    add(id: string, value: unknown): boolean {
      const track = trackOf(value)
      let added = false
      edit(id, (p) => {
        if (p.tracks.some((t) => t.id === track.id)) return null
        added = true
        return { ...p, tracks: [...p.tracks, track] }
      })
      return added
    },
    remove: (id: string, trackId: string): Playlist => edit(id, (p) => ({
      ...p, tracks: p.tracks.filter((track) => track.id !== trackId)
    })),
    move(id: string, trackId: string, direction: unknown): Playlist {
      if (direction !== -1 && direction !== 1) throw new Error('Invalid track movement.')
      return edit(id, (p) => {
        const from = p.tracks.findIndex((t) => t.id === trackId)
        const to = from + direction
        if (from < 0 || to < 0 || to >= p.tracks.length) return null
        const tracks = [...p.tracks]
        ;[tracks[from], tracks[to]] = [tracks[to], tracks[from]]
        return { ...p, tracks }
      })
    }
  }
}

export function createLikedSongs(path: string) {
  let data: Track[] | undefined

  function list(): Track[] {
    if (data) return data
    try {
      const raw: unknown = JSON.parse(readFileSync(path, 'utf8'))
      if (!Array.isArray(raw)) throw new Error('Invalid Liked Songs file.')
      return (data = raw.map(trackOf))
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') return (data = [])
      throw new Error('Could not read Liked Songs. The saved file was not changed.')
    }
  }

  function set(value: unknown, liked: unknown): Track[] {
    if (typeof liked !== 'boolean') throw new Error('Invalid like state.')
    const track = trackOf(value)
    const current = list()
    if (current.some((item) => item.id === track.id) === liked) return current
    const next = liked ? [track, ...current] : current.filter((item) => item.id !== track.id)
    try {
      mkdirSync(dirname(path), { recursive: true })
      writeAtomic(path, JSON.stringify(next, null, 2))
      return (data = next)
    } catch {
      throw new Error('Could not save Liked Songs. Check that the app data folder is writable.')
    }
  }

  return { list, set }
}
