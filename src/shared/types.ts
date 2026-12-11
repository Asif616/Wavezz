export type SearchCategory = 'songs' | 'videos' | 'albums' | 'artists'
export type RepeatMode = 'off' | 'all' | 'one'

export interface AlbumRef {
  id?: string
  name: string
}

export interface Track {
  id: string
  title: string
  artists: string[]
  album?: AlbumRef
  duration: number
  thumbnail?: string
}

export interface PlaylistSummary {
  id: string
  name: string
  trackCount: number
  thumbnails: string[]
}

export interface Playlist {
  id: string
  name: string
  createdAt: number
  updatedAt: number
  tracks: Track[]
}

export interface Lyrics {
  text: string
  credit?: string
  lines?: LyricLine[]
}

export interface LyricLine {
  at: number
  text: string
}

export interface LyricsMatch {
  title: string
  artists: string[]
  album?: string
  duration: number
}

export interface AlbumSummary {
  id: string
  title: string
  artists: string[]
  year?: string
  thumbnail?: string
  trackCount?: number
}

export interface ArtistSummary {
  id: string
  name: string
  subscribers?: string
  thumbnail?: string
}

export interface SearchResults {
  songs: Track[]
  videos: Track[]
  albums: AlbumSummary[]
  artists: ArtistSummary[]
  unavailable?: SearchCategory[]
}

export interface HomeSection {
  title: string
  subtitle?: string
  items: Track[]
}

export interface AlbumDetail {
  id: string
  title: string
  artists: string[]
  year?: string
  thumbnail?: string
  description?: string
  tracks: Track[]
}

export interface ArtistDetail {
  id: string
  name: string
  subscribers?: string
  thumbnail?: string
  description?: string
  topSongs: Track[]
  albums: AlbumSummary[]
}

export interface StreamHandle {
  url: string
  videoId: string
  expiresAt: number
}

export interface EngineInfo {
  version: string
  path: string
  source: 'bundled' | 'user'
}

export interface AppInfo {
  version: string
  electron: string
  chrome: string
  node: string
  platform: string
}

export interface UpdateAsset {
  name: string
  url: string
  size?: number
}

export interface UpdateInfo {
  version: string
  notes?: string[]
  publishedAt?: string
  asset?: UpdateAsset
}

export interface DownloadedUpdate {
  version: string
  bytes: number
  downloadedAt: number
}

export interface UpdateProgress {
  phase: 'downloading' | 'ready' | 'error' | 'cancelled'
  version: string
  received?: number
  total?: number
  message?: string
}

export interface CachedSong {
  track: Track
  bytes: number
  cachedAt: number
  lastPlayedAt: number
  contentType?: string
}

export interface PlaybackSession {
  version: 1
  queue: Track[]
  order: number[]
  cursor: number
  currentId: string | null
  progress: number
  duration: number
  savedAt: number
}

export interface AppSettings {
  volume: number
  muted: boolean
  repeat: RepeatMode
  shuffle: boolean
  keepPlaying: boolean
  sidebarCollapsed: boolean
  miniWidgetEnabled: boolean
  recentSearches: string[]
  dismissedUpdateVersion?: string
  cacheEnabled: boolean
  cacheMaxMb: number
}

export interface MiniPlayerSnapshot {
  current: Track | null
  isPlaying: boolean
  isLoading: boolean
  progress: number
  duration: number
  volume: number
  muted: boolean
  shuffle: boolean
  repeat: RepeatMode
  liked: boolean
  error: string | null
  /** Only meaningful for the widget-bound copy; main process overwrites it. */
  expanded: boolean
}

export type MiniCommand =
  | { type: 'toggle' }
  | { type: 'next' }
  | { type: 'prev' }
  | { type: 'seek'; value: number }
  | { type: 'setVolume'; value: number }
  | { type: 'toggleMute' }
  | { type: 'toggleShuffle' }
  | { type: 'cycleRepeat' }
  | { type: 'toggleLike' }

export interface MiniWidgetBounds {
  x?: number
  y?: number
  width: number
  height: number
  expanded: boolean
}

export interface WindowState {
  maximized: boolean
  focused: boolean
}

export interface ErrorPayload {
  code: string
  message: string
}

export interface WavezzApi {
  search(query: string): Promise<SearchResults>
  home(): Promise<HomeSection[]>
  album(id: string): Promise<AlbumDetail>
  artist(id: string): Promise<ArtistDetail>
  related(id: string): Promise<Track[]>
  lyrics(id: string, match?: LyricsMatch): Promise<Lyrics | null>

  playlists: {
    list(): Promise<PlaylistSummary[]>
    get(id: string): Promise<Playlist | null>
    create(name: string, track?: Track): Promise<Playlist>
    rename(id: string, name: string): Promise<Playlist>
    delete(id: string): Promise<void>
    add(id: string, track: Track): Promise<boolean>
    remove(id: string, trackId: string): Promise<Playlist>
    move(id: string, trackId: string, direction: -1 | 1): Promise<Playlist>
  }

  likes: {
    list(): Promise<Track[]>
    set(track: Track, liked: boolean): Promise<Track[]>
  }

  session: {
    get(): Promise<PlaybackSession | null>
    set(session: PlaybackSession): Promise<void>
    clear(): Promise<void>
  }

  cache: {
    list(): Promise<CachedSong[]>
    ensure(track: Track): Promise<void>
    remove(videoId: string): Promise<CachedSong[]>
    clear(): Promise<void>
    onChanged(callback: () => void): () => void
  }

  resolve(videoId: string): Promise<StreamHandle>
  prefetch(videoId: string): Promise<void>
  invalidate(videoId: string): Promise<void>

  settings: {
    get(): Promise<AppSettings>
    set(patch: Partial<AppSettings>): Promise<AppSettings>
  }

  engine: {
    info(): Promise<EngineInfo>
    update(): Promise<EngineInfo>
  }

  app: {
    info(): Promise<AppInfo>
    checkForUpdate(force?: boolean): Promise<UpdateInfo | null>
    openRelease(version: string): Promise<void>
    downloadedUpdate(): Promise<DownloadedUpdate | null>
    downloadUpdate(version: string): Promise<DownloadedUpdate>
    cancelUpdateDownload(): Promise<void>
    installUpdate(version: string): Promise<void>
    onUpdateProgress(callback: (progress: UpdateProgress) => void): () => void
  }

  win: {
    minimize(): void
    toggleMaximize(): void
    close(): void
    isMaximized(): Promise<boolean>
  }

  onWindowState(callback: (state: WindowState) => void): () => void

  mini: {
    /** Widget side: latest cached snapshot (null until main renderer reports). */
    getState(): Promise<MiniPlayerSnapshot | null>
    /** Widget side: tell main process we mounted and want the cached snapshot. */
    ready(): void
    /** Widget side: subscribe to snapshots pushed via the main process. */
    onState(callback: (state: MiniPlayerSnapshot) => void): () => void
    /** Widget side: send a playback command, relayed to the main renderer. */
    sendCommand(command: MiniCommand): void
    /** Widget side: expand/collapse the widget window. */
    setExpanded(expanded: boolean): void
    /** Widget side: restore/show/focus the full app and hide the widget. */
    openFullApp(): void
    /** Widget side: hide the widget until the main window is minimized again. */
    hideWidget(): void
    /** Widget side (collapsed disc manual drag): pointer position in screen coords. */
    dragStart(screenX: number, screenY: number): void
    dragMove(screenX: number, screenY: number): void
    dragEnd(): void
    /** Main renderer side: push a playback snapshot for the widget. */
    pushState(state: MiniPlayerSnapshot): void
    /** Main renderer side: receive commands relayed from the widget. */
    onCommand(callback: (command: MiniCommand) => void): () => void
  }
}
