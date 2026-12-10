import { create } from 'zustand'
import type { Track } from '@shared/types'
import { friendlyMessage } from '../lib/errors'
import { useUiStore } from './uiStore'

interface LikesState {
  tracks: Track[]
  loading: boolean
  ready: boolean
  error: string
  pending: string[]
  load(): Promise<void>
  toggle(track: Track): Promise<void>
}

export const useLikesStore = create<LikesState>((set, get) => ({
  tracks: [],
  loading: false,
  ready: false,
  error: '',
  pending: [],

  load: async () => {
    if (get().loading || get().ready) return
    set({ loading: true, error: '' })
    try {
      set({ tracks: await window.wavezz.likes.list(), ready: true })
    } catch (err) {
      set({ error: friendlyMessage(err) })
    } finally {
      set({ loading: false })
    }
  },

  toggle: async (track) => {
    const { ready, tracks, pending } = get()
    if (!ready || pending.includes(track.id)) return
    const liked = !tracks.some((item) => item.id === track.id)
    set({ pending: [...pending, track.id] })
    try {
      set({ tracks: await window.wavezz.likes.set(track, liked) })
    } catch (err) {
      useUiStore.getState().toast(friendlyMessage(err), 'error')
    } finally {
      set((state) => ({ pending: state.pending.filter((id) => id !== track.id) }))
    }
  }
}))
