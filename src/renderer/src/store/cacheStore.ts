import { create } from 'zustand'
import type { CachedSong, Track } from '@shared/types'
import { friendlyMessage } from '../lib/errors'
import { useUiStore } from './uiStore'

interface CacheState {
  entries: CachedSong[]
  loading: boolean
  ready: boolean
  error: string
  pending: string[]
  load(force?: boolean): Promise<void>
  ensure(track: Track): Promise<void>
  remove(trackId: string): Promise<void>
  clear(): Promise<void>
}

let subscribed = false

export const useCacheStore = create<CacheState>((set, get) => ({
  entries: [],
  loading: false,
  ready: false,
  error: '',
  pending: [],

  load: async (force = false) => {
    if (get().loading || (get().ready && !force)) return
    if (!subscribed) {
      subscribed = true
      window.wavezz.cache.onChanged(() => {
        void get().load(true)
      })
    }
    set({ loading: true, error: '' })
    try {
      set({ entries: await window.wavezz.cache.list(), ready: true })
    } catch (err) {
      set({ error: friendlyMessage(err) })
    } finally {
      set({ loading: false })
    }
  },

  ensure: async (track) => {
    try {
      await window.wavezz.cache.ensure(track)
    } catch {
      // Caching is best-effort; playback continues either way.
    }
  },

  remove: async (trackId) => {
    if (get().pending.includes(trackId)) return
    set((state) => ({ pending: [...state.pending, trackId] }))
    try {
      set({ entries: await window.wavezz.cache.remove(trackId) })
    } catch (err) {
      useUiStore.getState().toast(friendlyMessage(err), 'error')
    } finally {
      set((state) => ({ pending: state.pending.filter((id) => id !== trackId) }))
    }
  },

  clear: async () => {
    try {
      await window.wavezz.cache.clear()
      set({ entries: [] })
      useUiStore.getState().toast('Cached songs cleared', 'success')
    } catch (err) {
      useUiStore.getState().toast(friendlyMessage(err), 'error')
    }
  }
}))

export function useIsCached(trackId: string): boolean {
  return useCacheStore((s) => s.entries.some((entry) => entry.track.id === trackId))
}
