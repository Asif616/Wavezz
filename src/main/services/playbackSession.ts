import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { dirname } from 'node:path'
import type { PlaybackSession, Track } from '../../shared/types'
import { trackOf, writeAtomic } from './playlists'

const MAX_QUEUE = 1000

function finiteOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback
}

export function sanitizeSession(value: unknown): PlaybackSession | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Partial<PlaybackSession>
  if (raw.version !== 1 || !Array.isArray(raw.queue) || raw.queue.length === 0) return null

  const queue: Track[] = []
  const seen = new Set<string>()
  for (const item of raw.queue.slice(0, MAX_QUEUE)) {
    try {
      const track = trackOf(item)
      if (seen.has(track.id)) continue
      seen.add(track.id)
      queue.push(track)
    } catch {
      // Skip a single malformed entry instead of dropping the whole session.
    }
  }
  if (queue.length === 0) return null

  const currentId = typeof raw.currentId === 'string' && seen.has(raw.currentId) ? raw.currentId : null
  const wantedIndex = currentId ? queue.findIndex((t) => t.id === currentId) : -1

  // Rebuild a valid permutation: keep saved order entries that still resolve,
  // then append anything missing, then make sure the cursor points at current.
  const order: number[] = []
  const inOrder = new Set<number>()
  if (Array.isArray(raw.order)) {
    for (const entry of raw.order) {
      if (Number.isInteger(entry) && (entry as number) >= 0 && (entry as number) < queue.length && !inOrder.has(entry as number)) {
        inOrder.add(entry as number)
        order.push(entry as number)
      }
    }
  }
  for (let i = 0; i < queue.length; i++) if (!inOrder.has(i)) order.push(i)

  let cursor = Number.isInteger(raw.cursor) ? (raw.cursor as number) : wantIndexToCursor(order, wantedIndex)
  if (cursor < 0 || cursor >= order.length) cursor = wantIndexToCursor(order, wantedIndex)
  if (queue[order[cursor]]?.id !== currentId && wantedIndex >= 0) {
    cursor = Math.max(0, order.indexOf(wantedIndex))
  }

  const duration = Math.max(0, finiteOr(raw.duration, wantedIndex >= 0 ? queue[wantedIndex].duration : 0))
  const progress = Math.min(Math.max(0, finiteOr(raw.progress, 0)), duration > 0 ? duration : Number.MAX_SAFE_INTEGER)

  return {
    version: 1,
    queue,
    order,
    cursor,
    currentId,
    progress,
    duration,
    savedAt: finiteOr(raw.savedAt, Date.now())
  }
}

function wantIndexToCursor(order: number[], queueIndex: number): number {
  if (queueIndex < 0) return 0
  const at = order.indexOf(queueIndex)
  return at >= 0 ? at : 0
}

export function createPlaybackSessionStore(path: string) {
  let loaded = false
  let data: PlaybackSession | null = null

  function load(): PlaybackSession | null {
    if (loaded) return data
    loaded = true
    try {
      if (!existsSync(path)) return (data = null)
      return (data = sanitizeSession(JSON.parse(readFileSync(path, 'utf8'))))
    } catch {
      return (data = null)
    }
  }

  function persist(next: PlaybackSession | null): void {
    try {
      mkdirSync(dirname(path), { recursive: true })
      if (next) writeAtomic(path, JSON.stringify(next, null, 2))
      else rmSync(path, { force: true })
    } catch (err) {
      console.error('[session] could not save', err)
    }
    data = next
    loaded = true
  }

  return {
    get: load,
    set(value: unknown): void {
      persist(sanitizeSession(value))
    },
    clear(): void {
      persist(null)
    }
  }
}
