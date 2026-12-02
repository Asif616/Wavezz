import { useEffect } from 'react'
import { usePlayerStore } from '../store/playerStore'
import { useUiStore } from '../store/uiStore'

function editableTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null
  if (!el) return false
  const tag = el.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable
}

export function KeyboardShortcuts(): null {
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (document.querySelector('dialog[open]')) return
      const player = usePlayerStore.getState()
      const ui = useUiStore.getState()
      const mod = event.ctrlKey || event.metaKey

      if (mod && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        ui.openSearch()
        return
      }

      if (event.key === 'Escape') {
        if (ui.settingsOpen) ui.setSettingsOpen(false)
        else if (ui.queueOpen) ui.closeQueue()
        else if (ui.nowPlayingOpen) ui.closeNowPlaying()
        return
      }

      if (editableTarget(event.target)) return
      if (event.altKey) return

      // Let native buttons/links handle Space themselves.
      if (
        event.code === 'Space' &&
        (event.target as HTMLElement | null)?.closest?.('button, a, input[type="range"]')
      ) {
        return
      }

      if (event.key === '/' && !mod) {
        event.preventDefault()
        ui.openSearch()
        return
      }

      switch (event.code) {
        case 'Space':
          if (!player.current) return
          event.preventDefault()
          player.toggle()
          break
        case 'ArrowRight':
          event.preventDefault()
          if (!player.current) return
          if (mod) player.next()
          else player.seek(player.progress + (event.shiftKey ? 15 : 5))
          break
        case 'ArrowLeft':
          event.preventDefault()
          if (!player.current) return
          if (mod) player.prev()
          else player.seek(player.progress - (event.shiftKey ? 15 : 5))
          break
        case 'KeyM':
          player.toggleMute()
          break
        case 'KeyS':
          player.toggleShuffle()
          break
        case 'KeyR':
          player.cycleRepeat()
          break
        case 'KeyQ':
          if (!event.repeat) ui.toggleQueue()
          break
        default:
          break
      }
    }

    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return null
}
