import type { Lyrics, LyricsMatch } from '../../../shared/types'
import { parseSyncedLyrics } from '../../../shared/lyricTiming'

const cache = new Map<string, { until: number; lyrics: Lyrics | null }>()
const endpoint = 'https://lrclib.net/api/get'

function field(value: unknown): string {
  return typeof value === 'string' ? value.slice(0, 250).trim() : ''
}

function normalized(value: unknown): string {
  return field(value).normalize('NFKC').toLowerCase().replace(/\s+/g, ' ')
}

function normalizedArtist(value: unknown): string {
  return normalized(value).replace(/\p{P}+/gu, ' ').replace(/\s+/g, ' ').trim()
}

export async function getLrcLyrics(raw: unknown): Promise<Lyrics | null> {
  if (!raw || typeof raw !== 'object') return null
  const input = raw as Partial<LyricsMatch>
  const title = field(input.title)
  const artists = Array.isArray(input.artists)
    ? [...new Set(input.artists.slice(0, 30).map(field).filter((artist) => normalizedArtist(artist)))].slice(0, 5)
    : []
  const credits = new Set(artists.map(normalizedArtist))
  const album = field(input.album)
  const duration = input.duration
  if (!title || !artists.length || typeof duration !== 'number' || !Number.isFinite(duration) || duration <= 0 || duration > 7200) return null

  const key = JSON.stringify([normalized(title), [...credits], normalized(album), duration])
  const cached = cache.get(key)
  if (cached && cached.until > Date.now()) return cached.lyrics

  const remember = (lyrics: Lyrics | null): Lyrics | null => {
    cache.delete(key)
    cache.set(key, { until: Date.now() + 30 * 60 * 1000, lyrics })
    if (cache.size > 120) {
      const oldest = cache.keys().next().value
      if (oldest) cache.delete(oldest)
    }
    return lyrics
  }

  const deadline = AbortSignal.timeout(4500)
  // Undefined means a transient failure; don't cache it as an unavailable match.
  const lookup = async (artist: string): Promise<Lyrics | null | undefined> => {
    try {
      const url = new URL(endpoint)
      url.search = new URLSearchParams({ track_name: title, artist_name: artist, duration: String(Math.round(duration)) }).toString()
      if (album) url.searchParams.set('album_name', album)
      const response = await fetch(url, {
        headers: { 'User-Agent': 'Wavezz (Windows desktop music player)' },
        signal: deadline,
        redirect: 'error'
      })
      if (response.status === 404) return null
      if (!response.ok) return undefined
      const record = await response.json() as Record<string, unknown> | null
      if (!record || normalized(record.trackName) !== normalized(title) ||
        !credits.has(normalizedArtist(record.artistName)) ||
        (album && normalized(record.albumName) !== normalized(album)) ||
        typeof record.duration !== 'number' || !Number.isFinite(record.duration) || Math.abs(record.duration - duration) > 2 ||
        record.instrumental === true) return null
      if (typeof record.syncedLyrics === 'string' && record.syncedLyrics.length <= 64_000) {
        const lines = parseSyncedLyrics(record.syncedLyrics, duration)
        const vocals = lines.filter((line) => line.text)
        if (vocals.length >= 2) {
          return { text: vocals.map((line) => line.text).join('\n'), lines, credit: 'Timed lyrics from LRCLIB' }
        }
      }
      if (typeof record.plainLyrics !== 'string' || record.plainLyrics.length > 64_000) return null
      const text = record.plainLyrics.trim()
      return text ? { text, credit: 'Lyrics from LRCLIB' } : null
    } catch {
      return undefined
    }
  }

  const first = await lookup(artists[0])
  if (first?.lines) return remember(first)
  const alternatives = await Promise.all(artists.slice(1).map(lookup))
  const timed = alternatives.find((result) => result?.lines)
  if (timed) return remember(timed)
  const plain = first ?? alternatives.find((result) => result) ?? null
  return first === undefined || alternatives.includes(undefined) ? plain : remember(plain)
}
