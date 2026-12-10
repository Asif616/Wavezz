import { contextBridge, ipcRenderer } from 'electron'
import type { AppSettings, WindowState, WavezzApi } from '../shared/types'

const api: WavezzApi = {
  search: (query) => ipcRenderer.invoke('music:search', query),
  home: () => ipcRenderer.invoke('music:home'),
  album: (id) => ipcRenderer.invoke('music:album', id),
  artist: (id) => ipcRenderer.invoke('music:artist', id),
  related: (id) => ipcRenderer.invoke('music:related', id),
  lyrics: (id, match) => ipcRenderer.invoke('music:lyrics', id, match),

  playlists: {
    list: () => ipcRenderer.invoke('playlists:list'),
    get: (id) => ipcRenderer.invoke('playlists:get', id),
    create: (name, track) => ipcRenderer.invoke('playlists:create', name, track),
    rename: (id, name) => ipcRenderer.invoke('playlists:rename', id, name),
    delete: (id) => ipcRenderer.invoke('playlists:delete', id),
    add: (id, track) => ipcRenderer.invoke('playlists:add', id, track),
    remove: (id, trackId) => ipcRenderer.invoke('playlists:remove', id, trackId),
    move: (id, trackId, direction) => ipcRenderer.invoke('playlists:move', id, trackId, direction)
  },

  likes: {
    list: () => ipcRenderer.invoke('likes:list'),
    set: (track, liked) => ipcRenderer.invoke('likes:set', track, liked)
  },

  resolve: (videoId) => ipcRenderer.invoke('playback:resolve', videoId),
  prefetch: (videoId) => ipcRenderer.invoke('playback:prefetch', videoId),
  invalidate: (videoId) => ipcRenderer.invoke('playback:invalidate', videoId),

  settings: {
    get: () => ipcRenderer.invoke('settings:get'),
    set: (patch: Partial<AppSettings>) => ipcRenderer.invoke('settings:set', patch)
  },

  engine: {
    info: () => ipcRenderer.invoke('engine:info'),
    update: () => ipcRenderer.invoke('engine:update')
  },

  app: {
    info: () => ipcRenderer.invoke('app:info'),
    checkForUpdate: (force) => ipcRenderer.invoke('app:check-for-update', force),
    openRelease: (version) => ipcRenderer.invoke('app:open-release', version)
  },

  win: {
    minimize: () => ipcRenderer.send('window:minimize'),
    toggleMaximize: () => ipcRenderer.send('window:toggle-maximize'),
    close: () => ipcRenderer.send('window:close'),
    isMaximized: () => ipcRenderer.invoke('window:is-maximized')
  },

  onWindowState: (callback: (state: WindowState) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, state: WindowState): void => callback(state)
    ipcRenderer.on('window:state', listener)
    return () => ipcRenderer.removeListener('window:state', listener)
  }
}

contextBridge.exposeInMainWorld('wavezz', api)
