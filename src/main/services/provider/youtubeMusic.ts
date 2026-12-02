import { Innertube } from 'youtubei.js'
import type {
  AlbumDetail,
  AlbumSummary,
  ArtistDetail,
  ArtistSummary,
  HomeSection,
  Lyrics,
  SearchCategory,
  SearchResults,
  Track
} from '../../../shared/types'

type Raw = any

const cache = new Map<string, { at: number; value: unknown }>()
const TTL = 5 * 60 * 1000
const HOME_TTL = 10 * 60 * 1000

let clientPromise: Promise<Innertube> | null = null

function getClient(): Promise<Innertube> {
  if (!clientPromise) {
    clientPromise = Innertube.create({ retrieve_player: false } as any).catch((err) => {
      clientPromise = null
      throw err
    })
  }
  return clientPromise
}

function cached<T>(key: string, ttl: number, fn: () => Promise<T>): Promise<T> {
  const hit = cache.get(key)
  if (hit && Date.now() - hit.at < ttl) return Promise.resolve(hit.value as T)
  return fn().then((value) => {
    cache.set(key, { at: Date.now(), value })
    if (cache.size > 120) {
      const oldest = [...cache.entries()].sort((a, b) => a[1].at - b[1].at)[0]
      if (oldest) cache.delete(oldest[0])
    }
    return value
  })
}

export function clearProviderCache(): void {
  cache.clear()
}

export function getLyrics(id: string): Promise<Lyrics | null> {
  return cached(`lyrics:${id}`, TTL, async () => {
    const client = await getClient()
    try {
      const shelf = await client.music.getLyrics(id)
      const lyrics = text(shelf?.description)?.trim()
      return lyrics ? { text: lyrics, credit: text(shelf?.footer)?.trim() || undefined } : null
    } catch (err) {
      if (err instanceof Error && (
        err.message === 'Could not find target tab.' ||
        /lyrics.*(?:unavailable|not available|not found)|no lyrics/i.test(err.message)
      )) return null
      throw err
    }
  })
}

function text(value: Raw): string | undefined {
  if (value === null || value === undefined) return undefined
  if (typeof value === 'string') return value
  try {
    const out = value.toString?.()
    if (!out || out === '[object Object]') return undefined
    return out
  } catch {
    return undefined
  }
}

function parseSeconds(value: Raw): number {
  if (!value) return 0
  if (typeof value === 'number') return Math.max(0, Math.round(value))
  const seconds = Number(value.seconds)
  if (Number.isFinite(seconds) && seconds > 0) return Math.round(seconds)
  const txt = text(value.text)
  if (txt) {
    const parts = txt.split(':').map((p) => Number(p.replace(/\D/g, '')))
    if (parts.length === 2 && parts.every(Number.isFinite)) return parts[0] * 60 + parts[1]
    if (parts.length === 3 && parts.every(Number.isFinite)) return parts[0] * 3600 + parts[1] * 60 + parts[2]
  }
  return 0
}

function hiRes(url: string | undefined, size = 544): string | undefined {
  if (!url) return undefined
  if (!url.includes('googleusercontent')) return url
  return url.replace(/=w\d+-h\d+/, `=w${size}-h${size}`)
}

function bestThumb(node: Raw, size = 544): string | undefined {
  const list: Raw[] = node?.thumbnail?.contents ?? node?.thumbnails ?? (Array.isArray(node?.thumbnail) ? node.thumbnail : [])
  if (!Array.isArray(list) || list.length === 0) return undefined
  const best = [...list].sort((a, b) => (b?.width ?? 0) * (b?.height ?? 0) - (a?.width ?? 0) * (a?.height ?? 0))[0]
  return hiRes(best?.url, size)
}

function flexTitles(item: Raw): string[] {
  try {
    return (item?.flex_columns ?? []).map((col: Raw) => text(col?.title)).filter(Boolean) as string[]
  } catch {
    return []
  }
}

function mapTrack(item: Raw, fallbackArtist?: string[], fallbackThumb?: string): Track | null {
  const id = text(item?.id ?? item?.video_id)
  const title = text(item?.title)
  if (!id || !title) return null
  const flex = flexTitles(item)

  let artists: string[] =
    (item?.artists ?? []).map((a: Raw) => text(a?.name)).filter(Boolean) as string[]
  if (artists.length === 0 && fallbackArtist?.length) artists = fallbackArtist
  const author = text(item?.author?.name ?? item?.author)
  if (artists.length === 0) artists = (item?.authors ?? []).map((a: Raw) => text(a?.name)).filter(Boolean)
  if (artists.length === 0 && author) artists = [author]
  if (artists.length === 0 && flex[1]) {
    // Home shelves format the second column as "Artist • 254M plays"
    const candidate = flex[1].split(' • ')[0]?.trim()
    if (candidate && !/^\d/.test(candidate)) artists = [candidate]
  }

  const albumName = text(item?.album?.name) ?? flex[3] ?? undefined
  const albumId = text(item?.album?.id)

  return {
    id,
    title,
    artists: artists.length ? artists : ['Unknown artist'],
    album: albumName ? { id: albumId, name: albumName } : undefined,
    duration: parseSeconds(item?.duration),
    thumbnail: bestThumb(item, 544) ?? fallbackThumb
  }
}

export function getRelatedTracks(id: string): Promise<Track[]> {
  return cached(`related:${id}`, TTL, async () => {
    const yt = await getClient()
    const panel = await yt.music.getUpNext(id)
    const seen = new Set([id])
    const tracks: Track[] = []
    for (const item of panel.contents ?? []) {
      if (item.type !== 'PlaylistPanelVideo') continue
      const track = mapTrack(item)
      if (!track || seen.has(track.id)) continue
      seen.add(track.id)
      tracks.push(track)
      if (tracks.length === 20) break
    }
    return tracks
  })
}

function parseAlbumArtists(item: Raw): string[] {
  const direct = (item?.artists ?? []).map((a: Raw) => text(a?.name)).filter(Boolean) as string[]
  if (direct.length) return direct
  const strapline = text(item?.strapline_text_one)
  if (strapline) return [strapline]
  const flex = flexTitles(item)
  const meta = flex.find((f) => f.includes('•'))
  if (meta) {
    const parts = meta
      .split('•')
      .map((p) => p.trim())
      .filter((p) => p && !/^(album|single|ep|video|playlist)$/i.test(p) && !/^\d{4}$/.test(p) && !/songs?$/i.test(p))
    if (parts.length) return parts
  }
  return []
}

function mapAlbum(item: Raw): AlbumSummary | null {
  const id = text(item?.id)
  const title = text(item?.title)
  if (!id || !title) return null
  const flex = flexTitles(item)
  const meta = flex.find((f) => f.includes('•'))
  const yearFromMeta = meta?.match(/\b(19|20)\d{2}\b/)?.[0]
  return {
    id,
    title,
    artists: parseAlbumArtists(item),
    year: text(item?.year) ?? yearFromMeta,
    thumbnail: bestThumb(item, 544),
    trackCount: Number(item?.item_count) || undefined
  }
}

function mapArtist(item: Raw): ArtistSummary | null {
  const id = text(item?.id)
  const name = text(item?.name) ?? text(item?.title)
  if (!id || !name) return null
  const subtitle = text(item?.subtitle)
  const subscribers =
    text(item?.subscribers) ??
    subtitle?.match(/([\d.,]+\s*[KMB]?)\s+monthly audience/i)?.[1] ??
    subtitle?.match(/([\d.,]+\s*[KMB]?)\s+subscribers/i)?.[1]
  return { id, name, subscribers, thumbnail: bestThumb(item, 544) }
}

function trackLike(item: Raw): boolean {
  const type = text(item?.item_type)
  const id = text(item?.id)
  if (!id) return false
  return type === 'song' || type === 'video' || Boolean(item?.duration)
}

function searchTracks(q: string, type: 'song' | 'video'): Promise<Track[]> {
  return cached(`search:${type}:${q.toLowerCase()}`, TTL, async () => {
    const yt = await getClient()
    const response = await yt.music.search(q, { type })
    const items = type === 'video' ? response.videos?.contents : response.songs?.contents
    const seen = new Set<string>()
    const tracks: Track[] = []
    for (const item of items ?? []) {
      if (type === 'video' ? (item as Raw).item_type !== 'video' : !trackLike(item)) continue
      const track = mapTrack(item)
      if (!track || seen.has(track.id)) continue
      seen.add(track.id)
      tracks.push(track)
    }
    return tracks
  })
}

export async function searchMusic(query: string): Promise<SearchResults> {
  const q = query.trim()
  if (!q) return { songs: [], videos: [], albums: [], artists: [] }
  const yt = await getClient()
  const [songs, videos, albums, artists] = await Promise.allSettled([
    searchTracks(q, 'song'),
    searchTracks(q, 'video'),
    cached(`search:album:${q.toLowerCase()}`, TTL, async () => {
      const result = await yt.music.search(q, { type: 'album' })
      return (result.albums?.contents ?? []).map(mapAlbum).filter((item): item is AlbumSummary => item !== null)
    }),
    cached(`search:artist:${q.toLowerCase()}`, TTL, async () => {
      const result = await yt.music.search(q, { type: 'artist' })
      return (result.artists?.contents ?? []).map(mapArtist).filter((item): item is ArtistSummary => item !== null)
    })
  ])
  if (songs.status === 'rejected' && videos.status === 'rejected' && albums.status === 'rejected' && artists.status === 'rejected') {
    throw songs.reason
  }
  const categories = { songs, videos, albums, artists }
  const unavailable = (Object.keys(categories) as SearchCategory[]).filter((kind) => categories[kind].status === 'rejected')
  return {
    songs: songs.status === 'fulfilled' ? songs.value : [],
    videos: videos.status === 'fulfilled' ? videos.value : [],
    albums: albums.status === 'fulfilled' ? albums.value : [],
    artists: artists.status === 'fulfilled' ? artists.value : [],
    unavailable: unavailable.length ? unavailable : undefined
  }
}

export async function getAlbum(id: string): Promise<AlbumDetail> {
  return cached(`album:${id}`, TTL, async () => {
    const yt = await getClient()
    const album = await yt.music.getAlbum(id)
    const header = album.header
    const title = text(header?.title) ?? 'Unknown album'
    const artists = parseAlbumArtists(header)
    const subtitle = text(header?.subtitle)
    const year = subtitle?.match(/\b(19|20)\d{2}\b/)?.[0]
    // Album contents frequently omit per-track artwork, so fall back to the cover.
    const cover = bestThumb(header, 544)

    const tracks = (album.contents ?? [])
      .map((item: Raw) => mapTrack(item, artists, cover))
      .filter(Boolean) as Track[]

    return {
      id,
      title,
      artists: artists.length ? artists : [...new Set(tracks.flatMap((t) => t.artists))],
      year,
      thumbnail: cover ?? tracks[0]?.thumbnail,
      tracks
    }
  })
}

export async function getArtist(id: string): Promise<ArtistDetail> {
  return cached(`artist:${id}`, TTL, async () => {
    const yt = await getClient()
    const artist = await yt.music.getArtist(id)
    const header: Raw = artist.header
    const sections: Raw[] = (artist as Raw).sections ?? []

    const topSection =
      sections.find(
        (s) =>
          text(s?.header?.title)?.toLowerCase() === 'top songs' &&
          (s?.contents ?? []).some((i: Raw) => trackLike(i))
      ) ??
      sections.find((s) => s?.type === 'MusicShelf' && (s?.contents ?? []).some((i: Raw) => trackLike(i)))

    const artistThumb = bestThumb(header, 544)
    const topSongs = ((topSection?.contents ?? []) as Raw[])
      .filter(trackLike)
      .map((item) => mapTrack(item, undefined, artistThumb))
      .filter(Boolean) as Track[]

    const albumItems: AlbumSummary[] = []
    for (const section of sections) {
      const shelfTitle = text(section?.header?.title)?.toLowerCase() ?? ''
      if (!/album|single|ep/i.test(shelfTitle)) continue
      for (const item of section?.contents ?? []) {
        if (text(item?.item_type) !== 'album') continue
        const mapped = mapAlbum(item)
        if (mapped && !albumItems.some((a) => a.id === mapped.id)) albumItems.push(mapped)
      }
    }

    const name = text(header?.title) ?? topSongs[0]?.artists[0] ?? 'Unknown artist'
    const subtitle = text(header?.subtitle)
    return {
      id,
      name,
      subscribers: subtitle?.match(/([\d.,]+\s*[KMB]?)\s+monthly audience/i)?.[1],
      thumbnail: artistThumb ?? topSongs[0]?.thumbnail,
      topSongs,
      albums: albumItems.slice(0, 20)
    }
  })
}

const FALLBACK_SHELVES: Array<{ title: string; query: string }> = [
  { title: 'Chill', query: 'chill hits' },
  { title: 'Late night', query: 'late night songs' },
  { title: 'Focus', query: 'focus music' },
  { title: 'Throwbacks', query: 'throwback hits' }
]

export async function getHome(): Promise<HomeSection[]> {
  return cached('home', HOME_TTL, async () => {
    const yt = await getClient()
    const sections: HomeSection[] = []

    try {
      const feed = await yt.music.getHomeFeed()
      for (const raw of ((feed as Raw).sections ?? []) as Raw[]) {
        const title = text(raw?.header?.title)
        if (!title) continue
        if (!Array.isArray(raw?.contents)) continue
        const items = raw.contents
          .filter(trackLike)
          .map((item: Raw) => mapTrack(item))
          .filter(Boolean) as Track[]
        if (items.length < 4) continue
        sections.push({ title, items: items.slice(0, 12) })
        if (sections.length >= 6) break
      }
    } catch {
      // fall through to real search-backed shelves
    }

    if (sections.length < 2) {
      const existing = new Set(sections.map((s) => s.title.toLowerCase()))
      for (const shelf of FALLBACK_SHELVES) {
        if (existing.has(shelf.title.toLowerCase())) continue
        try {
          const songs = await searchTracks(shelf.query, 'song')
          if (songs.length >= 6) sections.push({ title: shelf.title, items: songs.slice(0, 12) })
        } catch {
          // ignore a single failing shelf
        }
        if (sections.length >= 6) break
      }
    }

    return sections
  })
}
