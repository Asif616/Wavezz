import { create } from 'zustand'
import type { PlaylistSummary, Track } from '@shared/types'
import { friendlyMessage } from '../lib/errors'

export type PlaylistDialogState =
  | { mode: 'create'; track?: Track }
  | { mode: 'pick'; track: Track }
  | { mode: 'rename' | 'delete'; id: string; name: string }

let request = 0

export const usePlaylistStore = create<{
  items: PlaylistSummary[]
  error: string | null
  revision: number
  dialog: PlaylistDialogState | null
  setDialog(dialog: PlaylistDialogState | null): void
  refresh(): Promise<void>
  changed(): void
}>((set, get) => ({
  items: [],
  error: null,
  revision: 0,
  dialog: null,
  setDialog: (dialog) => set({ dialog }),
  refresh: async () => {
    const current = ++request
    try {
      const items = await window.wavezz.playlists.list()
      if (current === request) set({ items, error: null })
    } catch (err) {
      if (current === request) set({ error: friendlyMessage(err) })
    }
  },
  changed: () => {
    set(({ revision }) => ({ revision: revision + 1 }))
    void get().refresh()
  }
}))
