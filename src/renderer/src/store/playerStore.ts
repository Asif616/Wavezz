import { create } from 'zustand'
import type { AppSettings, PlaybackSession, RepeatMode, Track } from '@shared/types'
import { audio, safeSeek } from '../lib/audio'

const RECENT_KEY = 'wavezz:recent'
const REFILL_THRESHOLD = 2
const CONTINUATION_BATCH = 12
const PLAYED_LIMIT = 100

let persistTimer: ReturnType<typeof setTimeout> | null = null

function persist(patch: Partial<AppSettings>): void {
  if (persistTimer) clearTimeout(persistTimer)
  persistTimer = setTimeout(() => {
    window.wavezz.settings.set(patch).catch(() => {})
  }, 450)
}

function identityOrder(length: number): number[] {
  return Array.from({ length }, (_, i) => i)
}

function shuffledOrder(length: number, first: number): number[] {
  const rest = identityOrder(length).filter((i) => i !== first)
  for (let i = rest.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[rest[i], rest[j]] = [rest[j], rest[i]]
  }
  return [first, ...rest]
}

function loadRecent(): Track[] {
  try {
    const parsed = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]')
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (t): t is Track =>
        Boolean(t) &&
        typeof t.id === 'string' &&
        typeof t.title === 'string' &&
        Array.isArray(t.artists) &&
        typeof t.duration === 'number'
    )
  } catch {
    return []
  }
}

function saveRecent(tracks: Track[]): void {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(tracks.slice(0, 12)))
  } catch {
    // storage unavailable — not critical
  }
}

export interface PlayerState {
  queue: Track[]
  order: number[]
  cursor: number
  current: Track | null
  isPlaying: boolean
  isLoading: boolean
  progress: number
  duration: number
  volume: number
  muted: boolean
  repeat: RepeatMode
  shuffle: boolean
  keepPlaying: boolean
  cacheEnabled: boolean
  restorePosition: number | null
  relatedLoadingToken: number | null
  waitingForRelatedToken: number | null
  error: string | null
  autoplayBlocked: boolean
  requestToken: number
  restartToken: number
  recent: Track[]
  consecutiveFailures: number

  init(settings: AppSettings): void
  restore(session: PlaybackSession | null): void
  flushSession(): void
  playTrack(track: Track, list?: Track[], startIndex?: number): void
  playRelated(track: Track): void
  playContext(tracks: Track[], startIndex: number, shuffle?: boolean): void
  clearRecent(): void
  jumpTo(orderPosition: number): void

  toggle(): void
  setPlaying(value: boolean): void
  next(auto?: boolean): void
  prev(): void
  handleEnded(): void
  replay(): void

  seek(seconds: number): void
  setProgress(seconds: number): void
  setDuration(seconds: number): void

  setVolume(value: number): void
  toggleMute(): void
  toggleShuffle(): void
  toggleKeepPlaying(): void
  refillUpcoming(initial?: boolean): boolean
  cycleRepeat(): void

  addToQueue(track: Track): void
  playNext(track: Track): void
  removeFromQueue(orderPosition: number): void
  moveUpcoming(from: number, to: number): void
  clearQueue(): void

  failPlayback(message: string): void
  notePlaying(): void
  clearError(): void
  setLoading(value: boolean): void
  setAutoplayBlocked(value: boolean): void

  peekNext(): Track | null
}

function withRecent(state: { recent: Track[] }, track: Track): Track[] {
  const next = [track, ...state.recent.filter((t) => t.id !== track.id)].slice(0, 12)
  saveRecent(next)
  return next
}

function startSingleTrack(state: PlayerState, track: Track): Partial<PlayerState> {
  let queue = state.queue
  let order = state.order
  let cursor = state.cursor
  let trackIndex = queue.findIndex((item) => item.id === track.id)
  const previousPosition = order.indexOf(trackIndex)

  if (previousPosition >= 0) {
    cursor = previousPosition
  } else {
    if (trackIndex < 0) {
      trackIndex = queue.length
      queue = [...queue, track]
    }
    order = [...order]
    cursor = Math.min(cursor + 1, order.length)
    order.splice(cursor, 0, trackIndex)
  }

  return {
    queue,
    order,
    cursor,
    current: track,
    isPlaying: true,
    isLoading: true,
    progress: 0,
    duration: track.duration || 0,
    error: null,
    autoplayBlocked: false,
    requestToken: state.requestToken + 1,
    recent: withRecent(state, track)
  }
}

function appendRelated(state: PlayerState, tracks: Track[], initial: boolean): Partial<PlayerState> {
  const seen = new Set(state.queue.map((track) => track.id))
  if (!initial) for (const track of state.recent) seen.add(track.id)
  const additions = tracks.filter((track) => {
    if (seen.has(track.id)) return false
    seen.add(track.id)
    return true
  }).slice(0, initial ? undefined : CONTINUATION_BATCH)
  if (!additions.length) return {}

  const start = state.queue.length
  const additionsOrder = state.shuffle
    ? shuffledOrder(additions.length + 1, 0).slice(1).map((i) => start + i - 1)
    : additions.map((_, i) => start + i)
  const queue = [...state.queue, ...additions]
  const order = [...state.order, ...additionsOrder]
  const trim = initial ? 0 : Math.max(0, state.cursor - PLAYED_LIMIT)
  if (!trim) return { queue, order }

  // Bound the played portion of long sessions without touching upcoming tracks.
  const discarded = new Set(order.slice(0, trim))
  const indices = new Map<number, number>()
  const kept = queue.filter((_, i) => {
    if (discarded.has(i)) return false
    indices.set(i, indices.size)
    return true
  })
  return { queue: kept, order: order.slice(trim).map((i) => indices.get(i)!), cursor: state.cursor - trim }
}

async function relatedWithDeadline(id: string): Promise<Track[]> {
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    return await Promise.race([
      window.wavezz.related(id),
      new Promise<Track[]>((resolve) => { timer = setTimeout(() => resolve([]), 8000) })
    ])
  } catch {
    return []
  } finally {
    if (timer !== undefined) clearTimeout(timer)
  }
}

let attempted: { token: number; initial: boolean } | null = null
let clearedQueueToken: number | null = null

function cancelContinuation(state: PlayerState): Partial<PlayerState> {
  if (attempted?.token === state.requestToken && !attempted.initial) {
    attempted = null
    return { relatedLoadingToken: null, waitingForRelatedToken: null }
  }
  return { waitingForRelatedToken: null }
}

const SESSION_SAVE_INTERVAL = 5000
let sessionTimer: ReturnType<typeof setTimeout> | null = null
let lastSessionSavedAt = 0
let lastSessionSignature = ''

function serializeSession(state: PlayerState): PlaybackSession | null {
  if (!state.current || state.queue.length === 0) return null
  return {
    version: 1,
    queue: state.queue,
    order: state.order,
    cursor: state.cursor,
    currentId: state.current.id,
    progress: Math.max(0, state.progress),
    duration: Math.max(0, state.duration || state.current.duration || 0),
    savedAt: Date.now()
  }
}

function saveSessionNow(state: PlayerState): void {
  lastSessionSavedAt = Date.now()
  const session = serializeSession(state)
  // Optional chaining keeps non-Electron harnesses (unit tests) working.
  if (session) void window.wavezz.session?.set(session).catch(() => {})
  else void window.wavezz.session?.clear().catch(() => {})
}

function scheduleSessionSave(state: PlayerState, force = false): void {
  const now = Date.now()
  const elapsed = now - lastSessionSavedAt
  if (force || elapsed >= SESSION_SAVE_INTERVAL) {
    if (sessionTimer) {
      clearTimeout(sessionTimer)
      sessionTimer = null
    }
    saveSessionNow(state)
    return
  }
  if (sessionTimer) return
  sessionTimer = setTimeout(() => {
    sessionTimer = null
    saveSessionNow(usePlayerStore.getState())
  }, SESSION_SAVE_INTERVAL - elapsed)
}

export const usePlayerStore = create<PlayerState>((set, get) => ({
  queue: [],
  order: [],
  cursor: 0,
  current: null,
  isPlaying: false,
  isLoading: false,
  progress: 0,
  duration: 0,
  volume: 0.8,
  muted: false,
  repeat: 'off',
  shuffle: false,
  keepPlaying: false,
  cacheEnabled: true,
  restorePosition: null,
  relatedLoadingToken: null,
  waitingForRelatedToken: null,
  error: null,
  autoplayBlocked: false,
  requestToken: 0,
  restartToken: 0,
  recent: loadRecent(),
  consecutiveFailures: 0,

  init: (settings) => {
    audio.volume = settings.volume
    audio.muted = settings.muted
    set({
      volume: settings.volume,
      muted: settings.muted,
      repeat: settings.repeat,
      shuffle: settings.shuffle,
      keepPlaying: settings.keepPlaying,
      cacheEnabled: settings.cacheEnabled ?? true
    })
  },

  restore: (session) => {
    if (!session || session.queue.length === 0) return
    let cursor = session.cursor
    const queueIndex = session.order[cursor]
    let current = queueIndex !== undefined ? session.queue[queueIndex] : undefined
    if (session.currentId) {
      const byId = session.queue.findIndex((t) => t.id === session.currentId)
      if (byId >= 0) {
        current = session.queue[byId]
        cursor = Math.max(0, session.order.indexOf(byId))
      }
    }
    if (!current) return

    const duration = session.duration > 0 ? session.duration : current.duration || 0
    let position = Math.min(Math.max(0, session.progress), duration > 0 ? duration : Math.max(0, session.progress))
    if (duration > 0 && position > duration - 5) position = 0

    set((state) => ({
      queue: [...session.queue],
      order: [...session.order],
      cursor,
      current,
      isPlaying: false,
      isLoading: true,
      progress: position,
      duration,
      error: null,
      autoplayBlocked: false,
      restorePosition: position > 2 ? position : null,
      requestToken: state.requestToken + 1,
      recent: withRecent(state, current)
    }))
  },

  flushSession: () => {
    if (sessionTimer) {
      clearTimeout(sessionTimer)
      sessionTimer = null
    }
    saveSessionNow(get())
  },

  playTrack: (track, list, startIndex) => {
    if (list && list.length > 0) {
      const index = Math.max(0, Math.min(startIndex ?? list.findIndex((t) => t.id === track.id), list.length - 1))
      get().playContext(list, index)
      return
    }

    set((state) => startSingleTrack(state, track))
  },

  playRelated: (track) => {
    // A selected track seeds its own queue, independent of search or history order.
    get().playContext([track], 0)
    get().refillUpcoming(true)
  },

  playContext: (tracks, startIndex, shuffleOverride) => {
    if (tracks.length === 0) return
    const index = Math.max(0, Math.min(startIndex, tracks.length - 1))
    const shuffle = shuffleOverride ?? get().shuffle
    if (shuffleOverride !== undefined && shuffle !== get().shuffle) persist({ shuffle })
    const order = shuffle ? shuffledOrder(tracks.length, index) : identityOrder(tracks.length)
    const cursor = shuffle ? 0 : index
    const track = tracks[index]
    set((state) => ({
      queue: [...tracks],
      shuffle,
      order,
      cursor,
      current: track,
      isPlaying: true,
      isLoading: true,
      progress: 0,
      duration: track.duration || 0,
      error: null,
      autoplayBlocked: false,
      requestToken: state.requestToken + 1,
      recent: withRecent(state, track)
    }))
  },

  clearRecent: () => {
    localStorage.removeItem(RECENT_KEY)
    set({ recent: [] })
  },

  jumpTo: (orderPosition) => {
    const state = get()
    const queueIndex = state.order[orderPosition]
    if (queueIndex === undefined) return
    const track = state.queue[queueIndex]
    if (!track) return
    set({
      cursor: orderPosition,
      current: track,
      isPlaying: true,
      isLoading: true,
      progress: 0,
      duration: track.duration || 0,
      error: null,
      requestToken: state.requestToken + 1,
      recent: withRecent(state, track)
    })
  },

  toggle: () => {
    const { current, isPlaying, error } = get()
    if (!current) return
    if (error) {
      get().clearError()
      set((s) => ({ requestToken: s.requestToken + 1, isPlaying: true }))
      return
    }
    if (!isPlaying && audio.ended) {
      get().replay()
      return
    }
    set({ isPlaying: !isPlaying, autoplayBlocked: false })
  },

  setPlaying: (value) => {
    if (!get().current) return
    set({ isPlaying: value, autoplayBlocked: false })
    if (value) audio.play().catch(() => {})
    else audio.pause()
  },

  next: (auto = false) => {
    const state = get()
    if (state.queue.length === 0) return

    let nextCursor = state.cursor + 1
    if (nextCursor >= state.order.length) {
      if (state.repeat === 'all' || !auto) {
        nextCursor = 0
      } else {
        set({ isPlaying: false, progress: state.duration })
        return
      }
    }

    const queueIndex = state.order[nextCursor]
    const track = state.queue[queueIndex]
    if (!track) return

    set({
      cursor: nextCursor,
      current: track,
      isPlaying: true,
      isLoading: true,
      progress: 0,
      duration: track.duration || 0,
      error: null,
      autoplayBlocked: false,
      requestToken: state.requestToken + 1,
      recent: withRecent(state, track)
    })
  },

  prev: () => {
    const state = get()
    if (!state.current) return
    if (state.progress > 4) {
      get().seek(0)
      return
    }
    if (state.queue.length === 0) return

    let prevCursor = state.cursor - 1
    if (prevCursor < 0) prevCursor = state.repeat === 'all' ? state.order.length - 1 : 0

    const queueIndex = state.order[prevCursor]
    const track = state.queue[queueIndex]
    if (!track) return

    set({
      cursor: prevCursor,
      current: track,
      isPlaying: true,
      isLoading: true,
      progress: 0,
      duration: track.duration || 0,
      error: null,
      autoplayBlocked: false,
      requestToken: state.requestToken + 1,
      recent: withRecent(state, track)
    })
  },

  handleEnded: () => {
    const state = get()
    if (!state.current) return
    if (state.repeat === 'one') {
      set((s) => ({ restartToken: s.restartToken + 1, progress: 0 }))
      return
    }
    if (state.repeat === 'off' && state.cursor >= state.order.length - 1) {
      const waiting = state.refillUpcoming()
      set({ isPlaying: false, progress: state.duration, waitingForRelatedToken: waiting ? state.requestToken : null })
      return
    }
    state.next(true)
  },

  replay: () => set((s) => ({ restartToken: s.restartToken + 1, progress: 0, isPlaying: true, waitingForRelatedToken: null })),

  seek: (seconds) => {
    const state = get()
    const total = Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : state.duration
    const target = Math.max(0, Math.min(total || 0, seconds))
    safeSeek(target)
    set({ progress: target })
  },

  setProgress: (seconds) => set({ progress: seconds }),
  setDuration: (seconds) => {
    if (Number.isFinite(seconds) && seconds > 0) set({ duration: seconds })
  },

  setVolume: (value) => {
    const volume = Math.min(1, Math.max(0, value))
    audio.volume = volume
    const muted = volume === 0
    audio.muted = muted
    set({ volume, muted })
    persist({ volume, muted })
  },

  toggleMute: () => {
    const muted = !get().muted
    audio.muted = muted
    set({ muted })
    persist({ muted })
  },

  toggleShuffle: () => {
    const state = get()
    const shuffle = !state.shuffle
    if (state.queue.length === 0) {
      set({ shuffle })
      persist({ shuffle })
      return
    }
    const currentIndex = state.current ? state.queue.findIndex((t) => t.id === state.current!.id) : 0
    const order = shuffle
      ? shuffledOrder(state.queue.length, Math.max(0, currentIndex))
      : identityOrder(state.queue.length)
    const cursor = Math.max(0, order.indexOf(currentIndex))
    set({ shuffle, order, cursor })
    persist({ shuffle })
  },

  toggleKeepPlaying: () => {
    const state = get()
    const keepPlaying = !state.keepPlaying
    if (keepPlaying) clearedQueueToken = null
    set({ keepPlaying, ...(keepPlaying ? {} : cancelContinuation(state)) })
    void window.wavezz.settings.set({ keepPlaying }).catch(() => {})
  },

  refillUpcoming: (initial = false) => {
    const state = get()
    if (!state.current || (!initial && (!state.keepPlaying || state.repeat !== 'off' || state.error ||
      state.order.length - state.cursor - 1 > REFILL_THRESHOLD))) return false

    const token = state.requestToken
    if (clearedQueueToken === token) return false
    if (attempted?.token === token) return state.relatedLoadingToken === token

    const attempt = { token, initial }
    attempted = attempt
    const id = state.current.id
    set({ relatedLoadingToken: token })

    void relatedWithDeadline(id).then((tracks) => {
      const latest = get()
      if (attempted !== attempt || latest.requestToken !== token || latest.current?.id !== id) return
      const allowed = initial || (latest.keepPlaying && latest.repeat === 'off' && !latest.error)
      const resume = allowed && latest.keepPlaying && latest.repeat === 'off' && latest.waitingForRelatedToken === token
      set({
        ...(allowed ? appendRelated(latest, tracks, initial) : {}),
        relatedLoadingToken: null,
        waitingForRelatedToken: null
      })
      if (resume && get().cursor + 1 < get().order.length) get().next(true)
    })
    return true
  },

  cycleRepeat: () => {
    const state = get()
    const repeat: RepeatMode = state.repeat === 'off' ? 'all' : state.repeat === 'all' ? 'one' : 'off'
    set({ repeat, ...(repeat === 'off' ? {} : cancelContinuation(state)) })
    persist({ repeat })
  },

  addToQueue: (track) => {
    const state = get()
    if (!state.current) {
      get().playTrack(track)
      return
    }
    if (state.queue.some((t) => t.id === track.id)) return
    const queue = [...state.queue, track]
    const order = [...state.order, queue.length - 1]
    set({ queue, order })
  },

  playNext: (track) => {
    const state = get()
    if (!state.current) {
      get().playTrack(track)
      return
    }
    const existing = state.queue.findIndex((t) => t.id === track.id)
    if (existing >= 0) {
      const order = state.order.filter((i) => i !== existing)
      const cursorAfterRemoval = state.cursor - (order.length < state.order.length && state.order.indexOf(existing) < state.cursor ? 1 : 0)
      const insertAt = Math.min(cursorAfterRemoval + 1, order.length)
      order.splice(insertAt, 0, existing)
      set({ order, cursor: cursorAfterRemoval })
      return
    }
    const queue = [...state.queue, track]
    const order = [...state.order]
    const insertAt = Math.min(state.cursor + 1, order.length)
    order.splice(insertAt, 0, queue.length - 1)
    set({ queue, order })
  },

  removeFromQueue: (orderPosition) => {
    const state = get()
    const queueIndex = state.order[orderPosition]
    if (queueIndex === undefined) return
    const removed = state.queue[queueIndex]
    const queue = state.queue.filter((_, i) => i !== queueIndex)
    const order = state.order
      .filter((i) => i !== queueIndex)
      .map((i) => (i > queueIndex ? i - 1 : i))

    if (removed && state.current?.id === removed.id) {
      const nextCursor = Math.min(orderPosition, Math.max(0, order.length - 1))
      const nextTrack = queue[order[nextCursor]]
      set({
        queue,
        order,
        cursor: nextCursor,
        current: nextTrack ?? null,
        isPlaying: nextTrack ? state.isPlaying : false,
        isLoading: Boolean(nextTrack),
        progress: 0,
        duration: nextTrack?.duration ?? 0,
        error: null,
        autoplayBlocked: false,
        requestToken: nextTrack ? state.requestToken + 1 : state.requestToken
      })
      return
    }

    let cursor = state.cursor
    if (orderPosition < state.cursor) cursor -= 1
    set({ queue, order, cursor: Math.max(0, Math.min(cursor, order.length - 1)) })
  },

  moveUpcoming: (from, to) => {
    const state = get()
    if (from === to || !Number.isInteger(from) || !Number.isInteger(to) ||
      from <= state.cursor || to <= state.cursor || from >= state.order.length || to >= state.order.length) return
    const order = [...state.order]
    const [trackIndex] = order.splice(from, 1)
    order.splice(to, 0, trackIndex)
    set({ order })
  },

  clearQueue: () => {
    const { current, requestToken } = get()
    // Clear entries without issuing a new playback request or refilling them immediately.
    attempted = null
    clearedQueueToken = requestToken
    set({
      queue: current ? [current] : [],
      order: current ? [0] : [],
      cursor: 0,
      relatedLoadingToken: null,
      waitingForRelatedToken: null
    })
  },

  failPlayback: (message) => {
    const state = get()
    const failures = state.consecutiveFailures + 1
    const canSkip = state.queue.length > 1 && failures <= 3

    set({
      error: message,
      isLoading: false,
      consecutiveFailures: failures,
      isPlaying: canSkip ? true : false
    })

    if (canSkip) {
      const token = state.requestToken
      setTimeout(() => {
        const latest = get()
        if (latest.requestToken === token && latest.error) latest.next(true)
      }, 1400)
    }
  },

  notePlaying: () => set({ isLoading: false, consecutiveFailures: 0, error: null }),
  clearError: () => set({ error: null }),
  setLoading: (value) => set({ isLoading: value }),
  setAutoplayBlocked: (value) => set({ autoplayBlocked: value }),

  peekNext: () => {
    const state = get()
    if (state.queue.length === 0) return null
    let nextCursor = state.cursor + 1
    if (nextCursor >= state.order.length) {
      if (state.repeat !== 'all') return null
      nextCursor = 0
    }
    return state.queue[state.order[nextCursor]] ?? null
  }
}))

// Persist resume state whenever the queue, current track, or position bucket
// changes. Saves are throttled to at most once every 5 seconds, plus an
// immediate save on flush (pause-adjacent changes still ride the throttle,
// and AudioEngine flushes on pagehide/visibilitychange).
usePlayerStore.subscribe((state) => {
  if (!state.current) {
    if (lastSessionSignature !== '') {
      lastSessionSignature = ''
      scheduleSessionSave(state)
    }
    return
  }
  const signature = [
    state.current.id,
    state.cursor,
    state.queue.map((t) => t.id).join(','),
    state.order.join(','),
    Math.floor(state.progress),
    state.isPlaying ? '1' : '0'
  ].join('|')
  if (signature === lastSessionSignature) return
  lastSessionSignature = signature
  scheduleSessionSave(state, !state.isPlaying)
})
