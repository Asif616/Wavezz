import { app, BrowserWindow, ipcMain, shell } from 'electron'
import { join } from 'node:path'
import type { AppSettings, StreamHandle } from '../shared/types'
import { getAlbum, getArtist, getHome, getLyrics, getRelatedTracks, searchMusic } from './services/provider/youtubeMusic'
import { resolveStream, invalidateStream } from './services/streamResolver'
import { audioProxy } from './services/audioProxy'
import { getEngineInfo, updateEngine } from './services/engine'
import { getSettings, updateSettings } from './services/settings'
import { createLikedSongs, createPlaylistLibrary } from './services/playlists'
import { getLrcLyrics } from './services/provider/lrclibLyrics'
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
  const checkForUpdate = createUpdateChecker(app.getVersion())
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
  handle('settings:set', (patch: Partial<AppSettings>) => updateSettings(patch ?? {}))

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
