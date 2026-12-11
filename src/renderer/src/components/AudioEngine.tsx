import { useEffect, useRef } from 'react'
import { usePlayerStore } from '../store/playerStore'
import { useUiStore } from '../store/uiStore'
import { audio } from '../lib/audio'
import { friendlyMessage } from '../lib/errors'

function mediaErrorMessage(): string {
  const code = audio.error?.code
  if (code === 2) return 'Network error while streaming.'
  if (code === 3) return 'This stream could not be decoded.'
  if (code === 4) return 'This audio format is not supported.'
  return 'Playback failed.'
}

export function AudioEngine(): null {
  const current = usePlayerStore((s) => s.current)
  const requestToken = usePlayerStore((s) => s.requestToken)
  const restartToken = usePlayerStore((s) => s.restartToken)
  const isPlaying = usePlayerStore((s) => s.isPlaying)
  const isLoading = usePlayerStore((s) => s.isLoading)
  const volume = usePlayerStore((s) => s.volume)
  const muted = usePlayerStore((s) => s.muted)
  const progress = usePlayerStore((s) => s.progress)
  const duration = usePlayerStore((s) => s.duration)
  const repeat = usePlayerStore((s) => s.repeat)
  const shuffle = usePlayerStore((s) => s.shuffle)
  const keepPlaying = usePlayerStore((s) => s.keepPlaying)
  const cacheEnabled = usePlayerStore((s) => s.cacheEnabled)
  const upcomingCount = usePlayerStore((s) => s.order.length - s.cursor - 1)

  const recovery = useRef<{ token: number; tried: boolean }>({ token: -1, tried: false })
  const prefetched = useRef<string | null>(null)
  const ensuredCache = useRef<string | null>(null)
  const loadedId = useRef<string | null>(null)

  /* Load a newly requested track. */
  useEffect(() => {
    if (!current) {
      audio.pause()
      audio.removeAttribute('src')
      audio.load()
      loadedId.current = null
      usePlayerStore.setState({ isLoading: false, progress: 0, duration: 0 })
      document.title = 'Wavezz'
      return
    }

    let cancelled = false
    const token = requestToken
    const store = usePlayerStore.getState()
    const restorePosition = store.restorePosition
    let restoreListener: (() => void) | null = null
    store.setLoading(true)
    // Stop the previous track immediately so it cannot keep playing (or write
    // stale progress) while the new stream is being resolved.
    audio.pause()
    loadedId.current = null
    usePlayerStore.setState({ progress: restorePosition ?? 0, error: null, autoplayBlocked: false, duration: current.duration || 0 })
    prefetched.current = null
    ensuredCache.current = null

    recovery.current = { token, tried: false }

    const load = async (): Promise<void> => {
      try {
        const handle = await window.wavezz.resolve(current.id)
        if (cancelled || usePlayerStore.getState().requestToken !== token) return
        loadedId.current = current.id
        audio.src = handle.url
        audio.load()
        if (restorePosition && restorePosition > 0) {
          let applied = false
          const applyRestore = (): void => {
            if (applied || cancelled || usePlayerStore.getState().requestToken !== token) return
            applied = true
            const target = Number.isFinite(audio.duration) && audio.duration > 0
              ? Math.min(restorePosition, Math.max(0, audio.duration - 0.05))
              : restorePosition
            try {
              audio.currentTime = target
            } catch {
              // ignore seek failures; playback still loads from the start
            }
            usePlayerStore.setState({ restorePosition: null, progress: target })
            if (restoreListener) audio.removeEventListener('loadedmetadata', restoreListener)
          }
          restoreListener = applyRestore
          audio.addEventListener('loadedmetadata', applyRestore)
          if (audio.readyState >= 1) applyRestore()
        }
        if (usePlayerStore.getState().isPlaying) {
          try {
            await audio.play()
          } catch (err: any) {
            if (err?.name === 'NotAllowedError') usePlayerStore.getState().setAutoplayBlocked(true)
            usePlayerStore.getState().setPlaying(false)
          }
        }
      } catch (err) {
        if (cancelled || usePlayerStore.getState().requestToken !== token) return
        const message = friendlyMessage(err)
        usePlayerStore.getState().failPlayback(message)
        useUiStore.getState().toast(message, 'error')
      }
    }

    void load()
    return () => {
      cancelled = true
      if (restoreListener) audio.removeEventListener('loadedmetadata', restoreListener)
    }
  }, [requestToken, current?.id])

  /* Play / pause intent. */
  useEffect(() => {
    if (!current) return
    if (isPlaying) {
      // The new track may still be resolving; its load effect starts playback.
      if (audio.src && loadedId.current === current.id) {
        audio.play().catch((err: any) => {
          if (err?.name === 'NotAllowedError') usePlayerStore.getState().setAutoplayBlocked(true)
        })
      }
    } else {
      audio.pause()
    }
  }, [isPlaying, current?.id])

  /* Volume. */
  useEffect(() => {
    audio.volume = volume
    audio.muted = muted
  }, [volume, muted])

  /* Repeat-one restart. */
  useEffect(() => {
    if (restartToken === 0) return
    audio.currentTime = 0
    usePlayerStore.getState().setProgress(0)
    audio.play().catch(() => {})
  }, [restartToken])

  /* Audio element events. */
  useEffect(() => {
    const onTime = (): void => {
      const store = usePlayerStore.getState()
      store.setProgress(audio.currentTime)
      if (Number.isFinite(audio.duration) && audio.duration > 0) store.setDuration(audio.duration)
    }
    const onLoaded = (): void => {
      if (Number.isFinite(audio.duration) && audio.duration > 0) usePlayerStore.getState().setDuration(audio.duration)
    }
    const onWaiting = (): void => usePlayerStore.getState().setLoading(true)
    const onPlaying = (): void => {
      const store = usePlayerStore.getState()
      store.notePlaying()
      const track = store.current
      if (track && ensuredCache.current !== track.id) {
        ensuredCache.current = track.id
        void window.wavezz.cache.ensure(track).catch(() => {})
      }
    }
    const onCanPlay = (): void => usePlayerStore.getState().setLoading(false)
    const onEnded = (): void => usePlayerStore.getState().handleEnded()
    const onStalled = (): void => usePlayerStore.getState().setLoading(true)

    let recovering = false
    const onError = async (): Promise<void> => {
      if (!audio.src || audio.error?.code === 1 || recovering) return
      const store = usePlayerStore.getState()
      const track = store.current
      if (!track) return
      const token = store.requestToken

      if (!recovery.current.tried) {
        recovery.current.tried = true
        recovering = true
        store.setLoading(true)
        const position = store.progress
        try {
          await window.wavezz.invalidate(track.id)
          const handle = await window.wavezz.resolve(track.id)
          if (usePlayerStore.getState().requestToken !== token) return
          loadedId.current = track.id
          audio.src = handle.url
          audio.load()
          const restore = (): void => {
            audio.removeEventListener('loadedmetadata', restore)
            try {
              audio.currentTime = position
            } catch {
              // ignore
            }
          }
          audio.addEventListener('loadedmetadata', restore)
          if (usePlayerStore.getState().isPlaying) await audio.play()
          recovering = false
          return
        } catch {
          recovering = false
        }
      }

      const detail = mediaErrorMessage()
      usePlayerStore.getState().failPlayback(detail)
      useUiStore.getState().toast(detail, 'error')
    }

    audio.addEventListener('timeupdate', onTime)
    audio.addEventListener('loadedmetadata', onLoaded)
    audio.addEventListener('durationchange', onLoaded)
    audio.addEventListener('waiting', onWaiting)
    audio.addEventListener('playing', onPlaying)
    audio.addEventListener('canplay', onCanPlay)
    audio.addEventListener('ended', onEnded)
    audio.addEventListener('stalled', onStalled)
    audio.addEventListener('error', onError)

    return () => {
      audio.removeEventListener('timeupdate', onTime)
      audio.removeEventListener('loadedmetadata', onLoaded)
      audio.removeEventListener('durationchange', onLoaded)
      audio.removeEventListener('waiting', onWaiting)
      audio.removeEventListener('playing', onPlaying)
      audio.removeEventListener('canplay', onCanPlay)
      audio.removeEventListener('ended', onEnded)
      audio.removeEventListener('stalled', onStalled)
      audio.removeEventListener('error', onError)
    }
  }, [])

  /* Keep a small buffer of related tracks so autoplay rarely needs to wait at the end. */
  useEffect(() => {
    if (keepPlaying && current && isPlaying && repeat === 'off') {
      usePlayerStore.getState().refillUpcoming()
    }
  }, [keepPlaying, current?.id, isPlaying, repeat, upcomingCount, requestToken])

  /* Pre-resolve the next track shortly before this one ends; when caching is
     on, download it fully so the transition needs no network at all. */
  useEffect(() => {
    if (!current || !duration || duration - progress > 22) return
    const next = usePlayerStore.getState().peekNext()
    if (!next || next.id === current.id) return
    if (prefetched.current === next.id) return
    prefetched.current = next.id
    if (cacheEnabled) void window.wavezz.cache.ensure(next).catch(() => {})
    else window.wavezz.prefetch(next.id).catch(() => {})
  }, [progress, duration, current?.id, upcomingCount, cacheEnabled])

  /* Surface a stalled stream instead of leaving the spinner running forever. */
  useEffect(() => {
    if (!isLoading || !current) return
    const token = usePlayerStore.getState().requestToken
    const timer = window.setTimeout(() => {
      const store = usePlayerStore.getState()
      if (!store.isLoading || store.requestToken !== token) return
      const message = 'Playback stalled. Check your connection and try again.'
      store.failPlayback(message)
      useUiStore.getState().toast(message, 'error')
    }, 30000)
    return () => window.clearTimeout(timer)
  }, [isLoading, current?.id])

  /* Window title. */
  useEffect(() => {
    document.title = current ? `${current.title} · ${current.artists[0] ?? 'Wavezz'} — Wavezz` : 'Wavezz'
  }, [current?.id, current?.title])

  /* Media Session metadata + controls. */
  useEffect(() => {
    if (!('mediaSession' in navigator)) return
    if (!current) {
      navigator.mediaSession.metadata = null
      return
    }
    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: current.title,
        artist: current.artists.join(', '),
        album: current.album?.name ?? '',
        artwork: current.thumbnail
          ? [
              { src: current.thumbnail, sizes: '544x544', type: 'image/jpeg' },
              { src: current.thumbnail.replace(/=w544-h544/, '=w240-h240'), sizes: '240x240', type: 'image/jpeg' }
            ]
          : []
      })
    } catch {
      // metadata is best-effort
    }
  }, [current?.id])

  useEffect(() => {
    if (!('mediaSession' in navigator)) return
    const ms = navigator.mediaSession
    try {
      ms.setActionHandler('play', () => usePlayerStore.getState().setPlaying(true))
      ms.setActionHandler('pause', () => usePlayerStore.getState().setPlaying(false))
      ms.setActionHandler('nexttrack', () => usePlayerStore.getState().next())
      ms.setActionHandler('previoustrack', () => usePlayerStore.getState().prev())
      ms.setActionHandler('seekbackward', (d) => usePlayerStore.getState().seek(usePlayerStore.getState().progress - (d.seekOffset ?? 10)))
      ms.setActionHandler('seekforward', (d) => usePlayerStore.getState().seek(usePlayerStore.getState().progress + (d.seekOffset ?? 10)))
      ms.setActionHandler('seekto', (d) => {
        if (typeof d.seekTime === 'number') usePlayerStore.getState().seek(d.seekTime)
      })
    } catch {
      // some handlers may be unsupported
    }
    return () => {
      try {
        ms.setActionHandler('play', null)
        ms.setActionHandler('pause', null)
        ms.setActionHandler('nexttrack', null)
        ms.setActionHandler('previoustrack', null)
        ms.setActionHandler('seekbackward', null)
        ms.setActionHandler('seekforward', null)
        ms.setActionHandler('seekto', null)
      } catch {
        // ignore
      }
    }
  }, [])

  useEffect(() => {
    if (!('mediaSession' in navigator)) return
    try {
      navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused'
    } catch {
      // ignore
    }
  }, [isPlaying])

  useEffect(() => {
    if (!('mediaSession' in navigator) || !duration || duration <= 0) return
    try {
      navigator.mediaSession.setPositionState({
        duration,
        playbackRate: audio.playbackRate || 1,
        position: Math.min(progress, duration)
      })
    } catch {
      // ignore
    }
  }, [progress, duration])

  /* Flush resume state when the window closes or is hidden. */
  useEffect(() => {
    const flush = (): void => usePlayerStore.getState().flushSession()
    const onVisibility = (): void => {
      if (document.visibilityState === 'hidden') flush()
    }
    window.addEventListener('pagehide', flush)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('pagehide', flush)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [])

  return null
}
