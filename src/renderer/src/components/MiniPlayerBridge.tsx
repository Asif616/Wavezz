import { useEffect } from 'react'
import type { MiniCommand, MiniPlayerSnapshot } from '@shared/types'
import { usePlayerStore } from '../store/playerStore'
import { useLikesStore } from '../store/likesStore'

function buildSnapshot(): MiniPlayerSnapshot {
  const p = usePlayerStore.getState()
  const liked = p.current
    ? useLikesStore.getState().tracks.some((t) => t.id === p.current!.id)
    : false
  return {
    current: p.current,
    isPlaying: p.isPlaying,
    isLoading: p.isLoading,
    progress: p.progress,
    duration: p.duration || p.current?.duration || 0,
    volume: p.volume,
    muted: p.muted,
    shuffle: p.shuffle,
    repeat: p.repeat,
    liked,
    error: p.error,
    expanded: false
  }
}

function sameExceptProgress(a: MiniPlayerSnapshot, b: MiniPlayerSnapshot): boolean {
  return (
    a.current?.id === b.current?.id &&
    a.isPlaying === b.isPlaying &&
    a.isLoading === b.isLoading &&
    a.duration === b.duration &&
    a.volume === b.volume &&
    a.muted === b.muted &&
    a.shuffle === b.shuffle &&
    a.repeat === b.repeat &&
    a.liked === b.liked &&
    a.error === b.error
  )
}

/**
 * Main-renderer side of the mini widget: mirrors player/likes stores into a
 * snapshot for the widget window, and applies widget commands using the same
 * store actions as PlayerBar. The <audio> element lives here, so the widget
 * must never own playback directly.
 */
export function MiniPlayerBridge() {
  useEffect(() => {
    let lastSent: MiniPlayerSnapshot | null = null
    let lastTime = 0
    let timer: ReturnType<typeof setTimeout> | null = null

    const send = (snap: MiniPlayerSnapshot): void => {
      lastSent = snap
      lastTime = Date.now()
      window.wavezz.mini.pushState(snap)
    }

    const maybeSend = (): void => {
      const snap = buildSnapshot()
      if (!lastSent) {
        send(snap)
        return
      }
      if (!sameExceptProgress(lastSent, snap)) {
        if (timer) {
          clearTimeout(timer)
          timer = null
        }
        send(snap)
        return
      }
      // Progress-only change: throttle to ~4Hz.
      const elapsed = Date.now() - lastTime
      if (elapsed >= 250) {
        send(snap)
      } else if (!timer) {
        timer = setTimeout(() => {
          timer = null
          send(buildSnapshot())
        }, 250 - elapsed)
      }
    }

    const unsubPlayer = usePlayerStore.subscribe(maybeSend)
    const unsubLikes = useLikesStore.subscribe(maybeSend)
    send(buildSnapshot())

    const applyCommand = (command: MiniCommand): void => {
      const player = usePlayerStore.getState()
      switch (command.type) {
        case 'toggle':
          player.toggle()
          break
        case 'next':
          player.next()
          break
        case 'prev':
          player.prev()
          break
        case 'seek':
          player.seek(command.value)
          break
        case 'setVolume':
          player.setVolume(command.value)
          break
        case 'toggleMute':
          player.toggleMute()
          break
        case 'toggleShuffle':
          player.toggleShuffle()
          break
        case 'cycleRepeat':
          player.cycleRepeat()
          break
        case 'toggleLike': {
          const current = usePlayerStore.getState().current
          if (current) void useLikesStore.getState().toggle(current)
          break
        }
      }
    }
    const offCommand = window.wavezz.mini.onCommand(applyCommand)

    return () => {
      unsubPlayer()
      unsubLikes()
      offCommand()
      if (timer) clearTimeout(timer)
    }
  }, [])

  return null
}
