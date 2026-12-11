import { randomUUID } from 'node:crypto'
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import type { CachedSong, Track } from '../../shared/types'
import { trackOf, writeAtomic } from './playlists'

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36'

const EXTENSIONS = ['m4a', 'webm', 'mp3', 'ogg', 'opus', 'aac', 'mp4'] as const

const CONTENT_TYPE_EXT: Record<string, string> = {
  'audio/mp4': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/webm': 'webm',
  'audio/mpeg': 'mp3',
  'audio/ogg': 'ogg',
  'audio/opus': 'opus',
  'audio/aac': 'aac'
}

const EXT_CONTENT_TYPE: Record<string, string> = {
  m4a: 'audio/mp4',
  mp4: 'audio/mp4',
  webm: 'audio/webm',
  mp3: 'audio/mpeg',
  ogg: 'audio/ogg',
  opus: 'audio/ogg',
  aac: 'audio/aac'
}

export interface AudioCacheLimits {
  enabled: boolean
  maxBytes: number
}

export interface AudioCacheDeps {
  resolve(videoId: string): Promise<{ url: string; expiresAt: number }>
  fetchFn?: typeof fetch
  getLimits(): AudioCacheLimits
}

interface CacheEntry extends CachedSong {
  fileName: string
}

export interface CachedFile {
  path: string
  contentType: string
  bytes: number
  entry: CachedSong
}

function extensionFor(contentType: string, url: string): string {
  const mapped = CONTENT_TYPE_EXT[contentType]
  if (mapped) return mapped
  try {
    const ext = new URL(url).pathname.split('.').pop()?.toLowerCase()
    if (ext && (EXTENSIONS as readonly string[]).includes(ext)) return ext === 'mp4' ? 'm4a' : ext
  } catch {
    // fall through to the default
  }
  return 'm4a'
}

export function createAudioCache(dir: string, indexPath: string, deps: AudioCacheDeps) {
  const fetchFn = deps.fetchFn ?? globalThis.fetch
  let loaded = false
  let entries = new Map<string, CacheEntry>()
  const inflight = new Map<string, Promise<CachedSong | null>>()
  const cancelled = new Set<string>()
  let changedListener: (() => void) | null = null
  let persistTimer: ReturnType<typeof setTimeout> | null = null

  function notify(): void {
    try {
      changedListener?.()
    } catch {
      // listeners are best-effort
    }
  }

  function persist(): void {
    try {
      mkdirSync(dir, { recursive: true })
      writeAtomic(indexPath, JSON.stringify({ version: 1, entries: [...entries.values()] }, null, 2))
    } catch (err) {
      console.error('[audio-cache] could not save index', err)
    }
  }

  function schedulePersist(): void {
    if (persistTimer) return
    persistTimer = setTimeout(() => {
      persistTimer = null
      persist()
    }, 2000)
    persistTimer.unref?.()
  }

  function filePath(entry: CacheEntry): string {
    return join(dir, entry.fileName)
  }

  function load(): void {
    if (loaded) return
    loaded = true
    mkdirSync(dir, { recursive: true })

    // Drop partial downloads left by an interrupted previous run.
    try {
      for (const name of readdirSync(dir)) {
        if (name.includes('.part-')) rmSync(join(dir, name), { force: true })
      }
    } catch {
      // directory may not exist on first run; created above
    }

    try {
      const parsed = JSON.parse(readFileSync(indexPath, 'utf8')) as { version?: number; entries?: unknown[] }
      if (parsed?.version === 1 && Array.isArray(parsed.entries)) {
        for (const raw of parsed.entries) {
          const item = raw as Partial<CacheEntry>
          if (!item || typeof item.fileName !== 'string') continue
          try {
            const track = trackOf(item.track)
            const bytes = typeof item.bytes === 'number' && Number.isFinite(item.bytes) && item.bytes > 0 ? item.bytes : 0
            if (!bytes || entries.has(track.id)) continue
            entries.set(track.id, {
              track,
              bytes,
              cachedAt: typeof item.cachedAt === 'number' ? item.cachedAt : Date.now(),
              lastPlayedAt: typeof item.lastPlayedAt === 'number' ? item.lastPlayedAt : Date.now(),
              contentType: typeof item.contentType === 'string' ? item.contentType : undefined,
              fileName: item.fileName
            })
          } catch {
            // skip malformed entry
          }
        }
      }
    } catch {
      entries = new Map()
    }

    // Prune entries whose files vanished or changed size, and orphan audio files.
    let changed = false
    for (const [id, entry] of [...entries]) {
      const path = filePath(entry)
      let ok = false
      try {
        ok = existsSync(path) && statSync(path).size === entry.bytes
      } catch {
        ok = false
      }
      if (!ok) {
        entries.delete(id)
        changed = true
      }
    }
    try {
      const keep = new Set([...entries.values()].map((e) => e.fileName))
      for (const name of readdirSync(dir)) {
        const ext = name.split('.').pop()?.toLowerCase()
        if (ext && (EXTENSIONS as readonly string[]).includes(ext) && !keep.has(name)) {
          rmSync(join(dir, name), { force: true })
        }
      }
    } catch {
      // best effort
    }
    if (changed) persist()
  }

  function totalBytes(): number {
    let total = 0
    for (const entry of entries.values()) total += entry.bytes
    return total
  }

  function enforceLimit(protectedIds: Iterable<string> = []): void {
    load()
    const { maxBytes } = deps.getLimits()
    if (!Number.isFinite(maxBytes) || maxBytes <= 0) return
    const keep = new Set(protectedIds)
    let total = totalBytes()
    if (total <= maxBytes) return
    const candidates = [...entries.values()]
      .filter((e) => !keep.has(e.track.id) && !inflight.has(e.track.id))
      .sort((a, b) => a.lastPlayedAt - b.lastPlayedAt || a.cachedAt - b.cachedAt)
    let changed = false
    for (const entry of candidates) {
      if (total <= maxBytes) break
      entries.delete(entry.track.id)
      rmSync(filePath(entry), { force: true })
      total -= entry.bytes
      changed = true
    }
    if (changed) {
      persist()
      notify()
    }
  }

  function toCachedSong(entry: CacheEntry): CachedSong {
    return {
      track: { ...entry.track },
      bytes: entry.bytes,
      cachedAt: entry.cachedAt,
      lastPlayedAt: entry.lastPlayedAt,
      ...(entry.contentType ? { contentType: entry.contentType } : {})
    }
  }

  function list(): CachedSong[] {
    load()
    return [...entries.values()]
      .sort((a, b) => b.lastPlayedAt - a.lastPlayedAt || b.cachedAt - a.cachedAt)
      .map(toCachedSong)
  }

  function getComplete(videoId: string): CachedFile | null {
    if (!/^[A-Za-z0-9_-]{6,20}$/.test(videoId)) return null
    load()
    const entry = entries.get(videoId)
    if (!entry) return null
    const path = filePath(entry)
    try {
      if (!existsSync(path) || statSync(path).size !== entry.bytes) throw new Error('incomplete')
    } catch {
      entries.delete(videoId)
      persist()
      notify()
      return null
    }
    return {
      path,
      contentType: entry.contentType ?? EXT_CONTENT_TYPE[entry.fileName.split('.').pop() ?? ''] ?? 'audio/mp4',
      bytes: entry.bytes,
      entry: toCachedSong(entry)
    }
  }

  function touch(videoId: string): void {
    const entry = entries.get(videoId)
    if (!entry) return
    const now = Date.now()
    if (now - entry.lastPlayedAt < 30_000) return
    entry.lastPlayedAt = now
    schedulePersist()
  }

  async function download(track: Track): Promise<CachedSong | null> {
    const limits = deps.getLimits()
    if (!limits.enabled) return null
    load()

    const existing = getComplete(track.id)
    if (existing) {
      const current = entries.get(track.id)!
      current.lastPlayedAt = Date.now()
      schedulePersist()
      return toCachedSong(current)
    }

    const pending = inflight.get(track.id)
    if (pending) return pending

    const task = (async (): Promise<CachedSong | null> => {
      mkdirSync(dir, { recursive: true })
      const stream = await deps.resolve(track.id)
      const response = await fetchFn(stream.url, {
        headers: {
          'user-agent': UA,
          accept: '*/*',
          'accept-encoding': 'identity',
          referer: 'https://music.youtube.com/'
        },
        redirect: 'follow'
      })
      if (!response.ok && response.status !== 206) throw new Error(`Upstream responded ${response.status}`)
      if (!response.body) throw new Error('Empty audio response')

      const contentType = (response.headers.get('content-type') ?? 'audio/mp4').split(';')[0].trim().toLowerCase()
      const ext = extensionFor(contentType, stream.url)
      const finalName = `${track.id}.${ext}`
      const tmpPath = join(dir, `${track.id}.${ext}.part-${randomUUID()}`)
      try {
        await pipeline(Readable.fromWeb(response.body as any), createWriteStream(tmpPath))
      } catch (err) {
        rmSync(tmpPath, { force: true })
        throw err
      }

      const bytes = statSync(tmpPath).size
      const declared = Number(response.headers.get('content-length'))
      if (bytes <= 0 || (Number.isFinite(declared) && declared > 0 && declared !== bytes)) {
        rmSync(tmpPath, { force: true })
        throw new Error('Incomplete audio download')
      }

      if (cancelled.has(track.id)) {
        cancelled.delete(track.id)
        rmSync(tmpPath, { force: true })
        return null
      }

      const previous = entries.get(track.id)
      if (previous && previous.fileName !== finalName) rmSync(join(dir, previous.fileName), { force: true })
      renameSync(tmpPath, join(dir, finalName))

      const now = Date.now()
      const entry: CacheEntry = {
        track: { ...track },
        bytes,
        cachedAt: previous?.cachedAt ?? now,
        lastPlayedAt: now,
        contentType,
        fileName: finalName
      }
      entries.set(track.id, entry)
      persist()
      enforceLimit([track.id])
      notify()
      return toCachedSong(entry)
    })()

    inflight.set(track.id, task)
    try {
      return await task
    } finally {
      if (inflight.get(track.id) === task) inflight.delete(track.id)
      cancelled.delete(track.id)
    }
  }

  async function ensureTrack(track: Track): Promise<void> {
    try {
      await download(track)
    } catch (err) {
      console.error('[audio-cache] download failed', track.id, (err as Error)?.message ?? err)
    }
  }

  function remove(videoId: string): CachedSong[] {
    load()
    if (inflight.has(videoId)) cancelled.add(videoId)
    const entry = entries.get(videoId)
    if (entry) {
      entries.delete(videoId)
      rmSync(filePath(entry), { force: true })
      persist()
      notify()
    }
    return list()
  }

  function clear(): void {
    load()
    for (const id of inflight.keys()) cancelled.add(id)
    entries.clear()
    try {
      for (const name of readdirSync(dir)) rmSync(join(dir, name), { force: true })
    } catch {
      // best effort
    }
    persist()
    notify()
  }

  return {
    list,
    getComplete,
    touch,
    download,
    ensureTrack,
    remove,
    clear,
    enforceLimit,
    createReadStream: (path: string, start?: number, end?: number) => createReadStream(path, { start, end }),
    setChangedListener(listener: (() => void) | null): void {
      changedListener = listener
    }
  }
}

export type AudioCacheService = ReturnType<typeof createAudioCache>
