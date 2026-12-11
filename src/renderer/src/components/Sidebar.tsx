import { useState } from 'react'
import {
  ChevronDown,
  FolderOpen,
  Home,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  Settings
} from 'lucide-react'
import { usePlayerStore } from '../store/playerStore'
import { useUiStore, type View } from '../store/uiStore'
import { usePlaylistStore } from '../store/playlistStore'
import { cn } from '../lib/format'
import { Artwork } from './Artwork'
import { BrandLogo } from './BrandLogo'
import { PlaylistCover } from './PlaylistCover'
import { LikedSongsCover } from './LikedSongsCover'

const NAV = [
  { view: 'home', label: 'Home', icon: Home },
  { view: 'search', label: 'Search', icon: Search },
  { view: 'library', label: 'Library', icon: FolderOpen }
] as const satisfies ReadonlyArray<{ view: View['name']; label: string; icon: typeof Home }>

export function Sidebar() {
  const view = useUiStore((s) => s.view)
  const go = useUiStore((s) => s.go)
  const collapsed = useUiStore((s) => s.sidebarCollapsed)
  const toggleSidebar = useUiStore((s) => s.toggleSidebar)
  const setSettingsOpen = useUiStore((s) => s.setSettingsOpen)
  const recent = usePlayerStore((s) => s.recent)
  const playRelated = usePlayerStore((s) => s.playRelated)
  const playlists = usePlaylistStore((s) => s.items)
  const setPlaylistDialog = usePlaylistStore((s) => s.setDialog)
  const [playlistsOpen, setPlaylistsOpen] = useState(true)

  return (
    <aside
      className={cn(
        'relative z-40 flex shrink-0 flex-col border-r border-white/[0.055] bg-[#0c0b11]/55 transition-[width] duration-300 ease-out',
        collapsed ? 'w-[76px]' : 'w-[236px]'
      )}
    >
      <div className={cn('flex h-20 shrink-0 items-center gap-2 px-3', collapsed && 'justify-center px-0')}>
        {!collapsed && (
          <>
            <BrandLogo className="h-12 w-12" />
            <p className="min-w-0 flex-1 truncate font-display text-[21px] font-semibold leading-none tracking-tight text-white">Wavezz</p>
          </>
        )}
        <button
          onClick={toggleSidebar}
          className={cn('icon-btn group/sidebar-toggle shrink-0', collapsed ? 'relative h-11 w-11 rounded-xl' : 'h-8 w-8')}
          aria-expanded={!collapsed}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? (
            <>
              <BrandLogo className="h-11 w-11 transition-opacity group-hover/sidebar-toggle:opacity-0 group-focus-visible/sidebar-toggle:opacity-0 motion-reduce:transition-none" />
              <PanelLeftOpen size={21} className="absolute text-primary opacity-0 transition-opacity group-hover/sidebar-toggle:opacity-100 group-focus-visible/sidebar-toggle:opacity-100 motion-reduce:transition-none" />
            </>
          ) : <PanelLeftClose size={16} />}
        </button>
      </div>

      <nav className="flex shrink-0 flex-col gap-1 px-2.5">
        {NAV.map((item) => {
          const active = view.name === item.view || (item.view === 'library' && (view.name === 'playlist' || view.name === 'liked' || view.name === 'cached'))
          const Icon = item.icon
          return (
            <button
              key={item.view}
              onClick={() => go({ name: item.view })}
              className={cn(
                'group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] font-medium transition-colors',
                active ? 'bg-primary/[0.13] text-primary' : 'text-white/50 hover:bg-white/[0.045] hover:text-white/85',
                collapsed && 'justify-center px-0'
              )}
              title={collapsed ? item.label : undefined}
              aria-label={item.label}
            >
              {active && <span className="absolute left-0 top-1/2 h-4 w-[2.5px] -translate-y-1/2 rounded-full bg-primary" />}
              <Icon size={18} strokeWidth={active ? 2.2 : 1.8} />
              {!collapsed && item.label}
            </button>
          )
        })}
      </nav>

      {!collapsed && (
        <div className="app-scroll mt-4 min-h-0 flex-1 overflow-y-auto px-2.5 pb-3">
          <p className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-white/40">Library</p>
          <button onClick={() => go({ name: 'liked' })} aria-current={view.name === 'liked' ? 'page' : undefined}
            className={cn('flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-[11.5px] text-white/75 hover:bg-white/5',
              view.name === 'liked' && 'bg-primary/10 text-primary')}>
            <LikedSongsCover className="size-8 rounded-md" />
            <span>Liked Songs</span>
          </button>
          <div className="mt-3 flex items-center justify-between gap-1 px-1 pb-1">
            <button type="button" aria-expanded={playlistsOpen} aria-controls="sidebar-playlists"
              onClick={() => setPlaylistsOpen(!playlistsOpen)}
              className="flex flex-1 items-center gap-1.5 rounded-md px-2 py-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-white/50 hover:text-white">
              <ChevronDown size={13} className={cn('transition-transform motion-reduce:transition-none', !playlistsOpen && '-rotate-90')} aria-hidden="true" />
              Playlists
            </button>
            <button className="icon-btn h-7 w-7" title="New playlist" aria-label="New playlist" onClick={() => {
              setPlaylistsOpen(true)
              setPlaylistDialog({ mode: 'create' })
            }}>
              <Plus size={15} />
            </button>
          </div>
          <div id="sidebar-playlists" hidden={!playlistsOpen}>
            {playlists.map((playlist) => (
              <button key={playlist.id} onClick={() => go({ name: 'playlist', id: playlist.id })}
                className={cn('flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-left text-[11.5px] text-white/75 hover:bg-white/5',
                  view.name === 'playlist' && view.id === playlist.id && 'bg-primary/10 text-primary')}>
                <PlaylistCover thumbnails={playlist.thumbnails} className="h-8 w-8 rounded-md" />
                <span className="truncate">{playlist.name}</span>
              </button>
            ))}
          </div>
          <div className="mt-5" />
          <div className="flex items-center justify-between px-3 pb-2">
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-white/28">Recently played</p>
            {recent.length > 0 && <span className="text-[10px] text-white/20">{Math.min(recent.length, 4)}</span>}
          </div>
          <div className="flex flex-col gap-0.5">
            {recent.slice(0, 4).map((track) => (
              <button
                key={track.id}
                onClick={() => playRelated(track)}
                className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-white/[0.05]"
              >
                <Artwork src={track.thumbnail} className="h-8 w-8" rounded="rounded-md" iconSize={13} />
                <div className="min-w-0">
                  <p className="truncate text-[11.5px] font-medium text-white/75">{track.title}</p>
                  <p className="truncate text-[10px] text-white/35">{track.artists.join(', ')}</p>
                </div>
              </button>
            ))}
            {recent.length === 0 && (
              <p className="px-3 py-2 text-[11px] leading-relaxed text-white/25">
                Songs you play will show up here.
              </p>
            )}
          </div>
        </div>
      )}

      {collapsed && <div className="flex-1" />}

      <div className="mt-auto shrink-0 px-2.5 pb-3">
        <button
          onClick={() => setSettingsOpen(true)}
          className={cn(
            'flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] font-medium text-white/45 transition-colors hover:bg-white/[0.045] hover:text-white/85',
            collapsed && 'justify-center px-0'
          )}
          title="Settings"
        >
          <Settings size={17} strokeWidth={1.8} />
          {!collapsed && 'Settings'}
        </button>
      </div>
    </aside>
  )
}
