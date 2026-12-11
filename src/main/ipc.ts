import { app, BrowserWindow, ipcMain, shell } from 'electron'
import { join } from 'node:path'
import type { AppSettings, MiniCommand, MiniPlayerSnapshot, StreamHandle } from '../shared/types'
import {
  beginMiniDrag,
  cacheMiniSnapshot,
  dragMiniTo,
  endMiniDrag,
  getMiniSnapshot,
  getMiniWindow,
  handleMiniSettingsChanged,
  dismissMiniWidget,
  openFullAppFromMini,
  sendMiniSnapshotTo,
  setMiniExpanded
} from './miniWidget'
import { getAlbum, getArtist, getHome, getLyrics, getRelatedTracks, searchMusic } from './services/provider/youtubeMusic'
import { resolveStream, invalidateStream } from './services/streamResolver'
import { audioProxy } from './services/audioProxy'
import { getEngineInfo, updateEngine } from './services/engine'
import { getSettings, updateSettings } from './services/settings'
import { createAudioCache } from './services/audioCache'
import { createPlaybackSessionStore } from './services/playbackSession'
import { createLikedSongs, createPlaylistLibrary, trackOf } from './services/playlists'
import { getLrcLyrics } from './services/provider/lrclibLyrics'
import { createUpdateDownloader } from './services/updateDownload'
import { createUpdateChecker, releaseUrl } from './services/updates'

function fail(err: unknown): never {
  const anyErr = err as { code?: string; message?: string; name?: string }
  const message = anyErr?.message ?? 'Something went wrong.'
  const prefixed = message.match(/^([A-Z][A-Z_]{2,}):/)
  const code = anyErr?.code?.startsWith?.('ENGINE')
    ? anyErr.code
    : anyErr?.name === 'PlaybackError'
      ? (anyErr as any).code
      : (prefixed?.[1] ?? 'ERROR')
  throw new Error(`${code}: ${message}`)
}

function handle<T>(channel: string, fn: (...args: any[]) => Promise<T> | T): void {
  ipcMain.handle(channel, async (_event, ...args: any[]) => {
    try {
      return await fn(...args)
    } catch (err) {
      fail(err)
    }
  })
}

function videoId(value: unknown): string {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{6,20}$/.test(value)) {
    throw new Error('INVALID_ID: Invalid track id.')
  }
  return value
}

export function registerIpc(getWindow: () => BrowserWindow | null): void {
  const playlists = createPlaylistLibrary(join(app.getPath('userData'), 'playlists.json'))
  const likes = createLikedSongs(join(app.getPath('userData'), 'liked-songs.json'))
  const sessionStore = createPlaybackSessionStore(join(app.getPath('userData'), 'playback-session.json'))
  const audioCache = createAudioCache(
    join(app.getPath('userData'), 'audio-cache'),
    join(app.getPath('userData'), 'audio-cache', 'cache-index.json'),
    {
      resolve: (id) => resolveStream(id),
      getLimits: () => {
        const settings = getSettings()
        return { enabled: settings.cacheEnabled, maxBytes: settings.cacheMaxMb * 1024 * 1024 }
      }
    }
  )
  audioProxy.cache = audioCache
  audioCache.setChangedListener(() => {
    const win = getWindow()
    if (win && !win.isDestroyed()) win.webContents.send('cache:changed')
  })
  const checkForUpdate = createUpdateChecker(app.getVersion())
  const updateDownloader = createUpdateDownloader(join(app.getPath('userData'), 'updates'), app.getVersion(), checkForUpdate)
  handle('music:search', (query: string) => {
    return searchMusic(typeof query === 'string' ? query.slice(0, 200) : '')
  })

  handle('music:home', () => getHome())
  handle('music:album', (id: string) => getAlbum(videoIdOrBrowseId(id)))
  handle('music:artist', (id: string) => getArtist(videoIdOrBrowseId(id)))
  handle('music:related', (id: unknown) => getRelatedTracks(videoId(id)))
  handle('music:lyrics', async (id: unknown, match: unknown) => {
    const track = videoId(id)
    return await getLrcLyrics(match) ?? getLyrics(track)
  })

  handle('playlists:list', playlists.list)
  handle('playlists:get', (id: unknown) => playlists.get(playlistId(id)))
  handle('playlists:create', playlists.create)
  handle('playlists:rename', (id: unknown, name: unknown) => playlists.rename(playlistId(id), name))
  handle('playlists:delete', (id: unknown) => playlists.delete(playlistId(id)))
  handle('playlists:add', (id: unknown, track: unknown) => playlists.add(playlistId(id), track))
  handle('playlists:remove', (id: unknown, track: unknown) => playlists.remove(playlistId(id), videoId(track)))
  handle('playlists:move', (id: unknown, track: unknown, direction: unknown) => playlists.move(playlistId(id), videoId(track), direction))

  handle('likes:list', likes.list)
  handle('likes:set', likes.set)

  handle('session:get', () => sessionStore.get())
  handle('session:set', (session: unknown) => {
    sessionStore.set(session)
  })
  handle('session:clear', () => {
    sessionStore.clear()
  })

  handle('cache:list', () => audioCache.list())
  handle('cache:ensure', async (track: unknown) => {
    await audioCache.ensureTrack(trackOf(track))
  })
  handle('cache:remove', (rawId: unknown) => audioCache.remove(videoId(rawId)))
  handle('cache:clear', () => {
    audioCache.clear()
  })

  handle('playback:resolve', async (rawId: unknown): Promise<StreamHandle> => {
    const id = videoId(rawId)
    const stream = await resolveStream(id)
    return {
      url: audioProxy.urlFor(id),
      videoId: id,
      expiresAt: stream.expiresAt
    }
  })

  handle('playback:prefetch', async (rawId: unknown) => {
    try {
      await resolveStream(videoId(rawId))
    } catch {
      // prefetch is best-effort
    }
  })

  handle('playback:invalidate', (rawId: unknown) => {
    invalidateStream(videoId(rawId))
  })

  handle('settings:get', () => getSettings())
  handle('settings:set', (patch: Partial<AppSettings>) => {
    const next = updateSettings(patch ?? {})
    if (patch && 'miniWidgetEnabled' in patch) handleMiniSettingsChanged()
    if (patch && ('cacheMaxMb' in patch || patch.cacheEnabled === true)) audioCache.enforceLimit()
    return next
  })

  // --- Mini widget relay ---------------------------------------------------
  // Main renderer pushes snapshots; widget renderer sends commands. Each
  // channel only accepts events from its intended window.
  handle('mini:get-state', () => getMiniSnapshot())

  ipcMain.on('mini:push-state', (event, raw: unknown) => {
    const main = getWindow()
    if (!main || event.sender !== main.webContents) return
    const snap = sanitizeSnapshot(raw)
    if (snap) cacheMiniSnapshot(snap)
  })

  ipcMain.on('mini:command', (event, raw: unknown) => {
    const miniWin = getMiniWindow()
    if (!miniWin || event.sender !== miniWin.webContents) return
    const command = sanitizeMiniCommand(raw)
    const main = getWindow()
    if (!command || !main || main.isDestroyed()) return
    main.webContents.send('mini:command', command)
  })

  ipcMain.on('mini:ready', (event) => {
    const miniWin = getMiniWindow()
    if (!miniWin || event.sender !== miniWin.webContents) return
    sendMiniSnapshotTo(event.sender)
  })

  ipcMain.on('mini:set-expanded', (event, value: unknown) => {
    const miniWin = getMiniWindow()
    if (!miniWin || event.sender !== miniWin.webContents) return
    setMiniExpanded(value === true)
  })

  ipcMain.on('mini:open-full-app', (event) => {
    const miniWin = getMiniWindow()
    if (!miniWin || event.sender !== miniWin.webContents) return
    openFullAppFromMini()
  })

  ipcMain.on('mini:hide', (event) => {
    const miniWin = getMiniWindow()
    if (!miniWin || event.sender !== miniWin.webContents) return
    dismissMiniWidget()
  })

  ipcMain.on('mini:drag-start', (event, screenX: unknown, screenY: unknown) => {
    const miniWin = getMiniWindow()
    if (!miniWin || event.sender !== miniWin.webContents) return
    if (typeof screenX === 'number' && Number.isFinite(screenX) && typeof screenY === 'number' && Number.isFinite(screenY)) {
      beginMiniDrag(screenX, screenY)
    }
  })

  ipcMain.on('mini:drag-move', (event, screenX: unknown, screenY: unknown) => {
    const miniWin = getMiniWindow()
    if (!miniWin || event.sender !== miniWin.webContents) return
    if (typeof screenX === 'number' && Number.isFinite(screenX) && typeof screenY === 'number' && Number.isFinite(screenY)) {
      dragMiniTo(screenX, screenY)
    }
  })

  ipcMain.on('mini:drag-end', (event) => {
    const miniWin = getMiniWindow()
    if (!miniWin || event.sender !== miniWin.webContents) return
    endMiniDrag()
  })

  handle('engine:info', () => getEngineInfo())
  handle('engine:update', () => updateEngine())

  handle('app:info', () => ({
    version: app.getVersion(),
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
    platform: process.platform
  }))

  handle('app:check-for-update', (force: unknown) => checkForUpdate(force === true))
  handle('app:open-release', (version: unknown) => shell.openExternal(releaseUrl(version)))
  handle('app:downloaded-update', () => updateDownloader.downloaded())
  handle('app:download-update', (version: unknown) => {
    if (typeof version !== 'string') throw new Error('Invalid update version.')
    return updateDownloader.download(version, (progress) => {
      const win = getWindow()
      if (win && !win.isDestroyed()) win.webContents.send('app:update-progress', progress)
    })
  })
  handle('app:cancel-update-download', () => {
    updateDownloader.cancel()
  })
  handle('app:install-update', (version: unknown) => {
    if (typeof version !== 'string') throw new Error('Invalid update version.')
    updateDownloader.install(version)
    setTimeout(() => app.quit(), 150)
  })

  ipcMain.on('window:minimize', (event) => BrowserWindow.fromWebContents(event.sender)?.minimize())
  ipcMain.on('window:toggle-maximize', (event) => {
    const win = BrowserWindow.fromWebContents(event.sender)
    if (!win) return
    if (win.isMaximized()) win.unmaximize()
    else win.maximize()
  })
  ipcMain.on('window:close', (event) => BrowserWindow.fromWebContents(event.sender)?.close())
  handle('window:is-maximized', () => {
    const win = getWindow()
    return Boolean(win?.isMaximized())
  })
}

function sanitizeSnapshot(raw: unknown): MiniPlayerSnapshot | null {
  if (!raw || typeof raw !== 'object') return null
  const s = raw as Record<string, unknown>
  const current =
    s.current && typeof s.current === 'object' && typeof (s.current as { id?: unknown }).id === 'string'
      ? (s.current as MiniPlayerSnapshot['current'])
      : null
  const num = (v: unknown, fallback = 0): number =>
    typeof v === 'number' && Number.isFinite(v) ? v : fallback
  return {
    current,
    isPlaying: s.isPlaying === true,
    isLoading: s.isLoading === true,
    progress: Math.max(0, num(s.progress)),
    duration: Math.max(0, num(s.duration)),
    volume: Math.min(1, Math.max(0, num(s.volume, 0.8))),
    muted: s.muted === true,
    shuffle: s.shuffle === true,
    repeat: s.repeat === 'all' || s.repeat === 'one' ? s.repeat : 'off',
    liked: s.liked === true,
    error: typeof s.error === 'string' ? s.error : null,
    expanded: false
  }
}

function sanitizeMiniCommand(raw: unknown): MiniCommand | null {
  if (!raw || typeof raw !== 'object') return null
  const cmd = raw as { type?: unknown; value?: unknown }
  switch (cmd.type) {
    case 'toggle':
    case 'next':
    case 'prev':
    case 'toggleMute':
    case 'toggleShuffle':
    case 'cycleRepeat':
    case 'toggleLike':
      return { type: cmd.type }
    case 'seek':
      return typeof cmd.value === 'number' && Number.isFinite(cmd.value)
        ? { type: 'seek', value: Math.max(0, cmd.value) }
        : null
    case 'setVolume':
      return typeof cmd.value === 'number' && Number.isFinite(cmd.value)
        ? { type: 'setVolume', value: Math.min(1, Math.max(0, cmd.value)) }
        : null
    default:
      return null
  }
}

function playlistId(value: unknown): string {
  if (typeof value !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value)) {
    throw new Error('Invalid playlist id.')
  }
  return value
}

function videoIdOrBrowseId(value: unknown): string {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{6,60}$/.test(value)) {
    throw new Error('INVALID_ID: Invalid browse id.')
  }
  return value
}
