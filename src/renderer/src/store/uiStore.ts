import { create } from 'zustand'
import type { AppSettings } from '@shared/types'

export type View =
  | { name: 'home' }
  | { name: 'search'; query?: string; focusKey?: number }
  | { name: 'library' }
  | { name: 'liked' }
  | { name: 'cached' }
  | { name: 'playlist'; id: string }
  | { name: 'album'; id: string }
  | { name: 'artist'; id: string }

export type ToastKind = 'info' | 'error' | 'success'

export interface Toast {
  id: number
  message: string
  kind: ToastKind
}

interface UiState {
  view: View
  history: View[]
  nowPlayingOpen: boolean
  queueOpen: boolean
  settingsOpen: boolean
  sidebarCollapsed: boolean
  miniWidgetEnabled: boolean
  recentSearches: string[]
  toasts: Toast[]

  init(settings: AppSettings): void
  go(view: View): void
  back(): void
  openSearch(query?: string): void
  setSearchQuery(query: string): void
  openNowPlaying(): void
  closeNowPlaying(): void
  toggleQueue(): void
  closeQueue(): void
  setSettingsOpen(value: boolean): void
  setMiniWidgetEnabled(value: boolean): void
  toggleSidebar(): void
  addRecentSearch(query: string): void
  removeRecentSearch(query: string): void
  toast(message: string, kind?: ToastKind): void
  dismissToast(id: number): void
}

let toastId = 0

export const useUiStore = create<UiState>((set, get) => ({
  view: { name: 'home' },
  history: [],
  nowPlayingOpen: false,
  queueOpen: false,
  settingsOpen: false,
  sidebarCollapsed: false,
  miniWidgetEnabled: false,
  recentSearches: [],
  toasts: [],

  init: (settings) =>
    set({
      sidebarCollapsed: settings.sidebarCollapsed,
      miniWidgetEnabled: settings.miniWidgetEnabled ?? false,
      recentSearches: settings.recentSearches
    }),

  go: (view) => {
    const current = get().view
    set({
      view,
      history: [...get().history.slice(-19), current],
      nowPlayingOpen: false,
      settingsOpen: false
    })
  },

  back: () => {
    const history = get().history
    const previous = history[history.length - 1]
    if (!previous) return
    set({ view: previous, history: history.slice(0, -1) })
  },

  openSearch: (query) => {
    get().go({ name: 'search', query, focusKey: Date.now() })
  },

  setSearchQuery: (query) => {
    const current = get().view
    if (current.name !== 'search') return
    set({ view: { ...current, query } })
  },

  openNowPlaying: () => set({ nowPlayingOpen: true, settingsOpen: false }),
  closeNowPlaying: () => set({ nowPlayingOpen: false }),
  toggleQueue: () => set((state) => ({ queueOpen: !state.queueOpen })),
  closeQueue: () => set({ queueOpen: false }),
  setSettingsOpen: (value) => set({ settingsOpen: value }),

  setMiniWidgetEnabled: (value) => set({ miniWidgetEnabled: value }),

  toggleSidebar: () => {
    const sidebarCollapsed = !get().sidebarCollapsed
    set({ sidebarCollapsed })
    window.wavezz.settings.set({ sidebarCollapsed }).catch(() => {})
  },

  addRecentSearch: (query) => {
    const value = query.trim()
    if (!value) return
    const recentSearches = [value, ...get().recentSearches.filter((q) => q.toLowerCase() !== value.toLowerCase())].slice(0, 8)
    set({ recentSearches })
    window.wavezz.settings.set({ recentSearches }).catch(() => {})
  },

  removeRecentSearch: (query) => {
    const recentSearches = get().recentSearches.filter((item) => item !== query)
    set({ recentSearches })
    window.wavezz.settings.set({ recentSearches }).catch(() => {})
  },

  toast: (message, kind = 'info') => {
    const id = ++toastId
    set({ toasts: [...get().toasts.slice(-3), { id, message, kind }] })
    setTimeout(() => {
      set({ toasts: get().toasts.filter((t) => t.id !== id) })
    }, 4600)
  },

  dismissToast: (id) => set({ toasts: get().toasts.filter((t) => t.id !== id) })
}))
