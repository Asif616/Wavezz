import { Component, useEffect, useState, type ReactNode } from 'react'
import { usePlayerStore } from './store/playerStore'
import { useUiStore } from './store/uiStore'
import { usePlaylistStore } from './store/playlistStore'
import { useLikesStore } from './store/likesStore'
import { useCacheStore } from './store/cacheStore'
import { BrandLogo } from './components/BrandLogo'
import { PlaylistDialog } from './components/PlaylistDialog'
import { Titlebar } from './components/Titlebar'
import { Sidebar } from './components/Sidebar'
import { PlayerBar } from './components/PlayerBar'
import { AudioEngine } from './components/AudioEngine'
import { MiniPlayerBridge } from './components/MiniPlayerBridge'
import { NowPlaying } from './components/NowPlaying'
import { SettingsModal } from './components/SettingsModal'
import { Toasts } from './components/Toasts'
import { OfflineBanner } from './components/OfflineBanner'
import { UpdateDialog } from './components/UpdateDialog'
import { KeyboardShortcuts } from './components/KeyboardShortcuts'
import { HomeView } from './views/HomeView'
import { SearchView } from './views/SearchView'
import { QueueDrawer } from './components/QueueDrawer'
import { AlbumView } from './views/AlbumView'
import { ArtistView } from './views/ArtistView'
import { CachedSongsView, LibraryView, LikedSongsView, PlaylistView } from './views/PlaylistView'

class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null }

  static getDerivedStateFromError(error: Error): { error: Error } {
    return { error }
  }

  render() {
    if (this.state.error) {
      return (
        <div className="grid h-screen place-items-center bg-[#0b0a0f] px-8 text-center">
          <div>
            <p className="font-display text-2xl text-white">Wavezz hit a snag</p>
            <p className="mx-auto mt-2 max-w-md text-[12px] leading-relaxed text-white/40">{this.state.error.message}</p>
            <button onClick={() => window.location.reload()} className="btn-primary mt-6">
              Reload app
            </button>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

function Viewport() {
  const view = useUiStore((s) => s.view)

  if (view.name === 'home') return <HomeView />
  if (view.name === 'search') return <SearchView />
  if (view.name === 'album') return <AlbumView id={view.id} />
  if (view.name === 'library') return <LibraryView />
  if (view.name === 'liked') return <LikedSongsView />
  if (view.name === 'cached') return <CachedSongsView />
  if (view.name === 'playlist') return <PlaylistView id={view.id} />
  return <ArtistView id={view.id} />
}

function Shell() {
  const [ready, setReady] = useState(false)
  const view = useUiStore((s) => s.view)
  const nowPlayingOpen = useUiStore((s) => s.nowPlayingOpen)
  const queueOpen = useUiStore((s) => s.queueOpen)

  useEffect(() => {
    let cancelled = false
    void usePlaylistStore.getState().refresh()
    void useLikesStore.getState().load()
    void useCacheStore.getState().load()
    window.wavezz
      .settings.get()
      .then(async (settings) => {
        if (cancelled) return
        usePlayerStore.getState().init(settings)
        useUiStore.getState().init(settings)
        const session = await window.wavezz.session.get().catch(() => null)
        if (!cancelled && session) usePlayerStore.getState().restore(session)
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setReady(true)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const viewKey =
    'id' in view ? `${view.name}-${view.id}` : view.name

  if (!ready) {
    return (
      <div className="grid h-screen place-items-center bg-[#0b0a0f]">
        <div className="flex flex-col items-center gap-4 animate-fade">
          <BrandLogo className="h-14 w-14" />
          <p className="font-display text-[22px] font-semibold tracking-tight text-white">Wavezz</p>
        </div>
      </div>
    )
  }

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden text-ink">
      <Titlebar />
      <UpdateDialog />
      <div className="relative isolate flex min-h-0 flex-1 overflow-hidden">
        <Sidebar />
        <main className="relative min-w-0 flex-1 overflow-hidden">
          <div key={viewKey} className="app-scroll h-full overflow-y-auto">
            <Viewport />
          </div>
          {nowPlayingOpen && <NowPlaying />}
        </main>
        {queueOpen && <QueueDrawer />}
      </div>
      <PlayerBar />
      <Toasts />
      <OfflineBanner />
      <SettingsModal />
      <PlaylistDialog />
      <AudioEngine />
      <MiniPlayerBridge />
      <KeyboardShortcuts />
    </div>
  )
}

export default function App() {
  return (
    <ErrorBoundary>
      <Shell />
    </ErrorBoundary>
  )
}
