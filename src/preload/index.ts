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

  session: {
    get: () => ipcRenderer.invoke('session:get'),
    set: (session) => ipcRenderer.invoke('session:set', session),
    clear: () => ipcRenderer.invoke('session:clear')
  },

  cache: {
    list: () => ipcRenderer.invoke('cache:list'),
    ensure: (track) => ipcRenderer.invoke('cache:ensure', track),
    remove: (videoId) => ipcRenderer.invoke('cache:remove', videoId),
    clear: () => ipcRenderer.invoke('cache:clear'),
    onChanged: (callback) => {
      const listener = (): void => callback()
      ipcRenderer.on('cache:changed', listener)
      return () => ipcRenderer.removeListener('cache:changed', listener)
    }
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
    openRelease: (version) => ipcRenderer.invoke('app:open-release', version),
    downloadedUpdate: () => ipcRenderer.invoke('app:downloaded-update'),
    downloadUpdate: (version) => ipcRenderer.invoke('app:download-update', version),
    cancelUpdateDownload: () => ipcRenderer.invoke('app:cancel-update-download'),
    installUpdate: (version) => ipcRenderer.invoke('app:install-update', version),
    onUpdateProgress: (callback) => {
      const listener = (_event: Electron.IpcRendererEvent, progress: import('../shared/types').UpdateProgress): void => callback(progress)
      ipcRenderer.on('app:update-progress', listener)
      return () => ipcRenderer.removeListener('app:update-progress', listener)
    }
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
  },

  mini: {
    getState: () => ipcRenderer.invoke('mini:get-state'),
    ready: () => ipcRenderer.send('mini:ready'),
    onState: (callback) => {
      const listener = (_event: Electron.IpcRendererEvent, state: import('../shared/types').MiniPlayerSnapshot): void =>
        callback(state)
      ipcRenderer.on('mini:state', listener)
      return () => ipcRenderer.removeListener('mini:state', listener)
    },
    sendCommand: (command) => ipcRenderer.send('mini:command', command),
    setExpanded: (expanded) => ipcRenderer.send('mini:set-expanded', expanded),
    openFullApp: () => ipcRenderer.send('mini:open-full-app'),
    hideWidget: () => ipcRenderer.send('mini:hide'),
    dragStart: (screenX, screenY) => ipcRenderer.send('mini:drag-start', screenX, screenY),
    dragMove: (screenX, screenY) => ipcRenderer.send('mini:drag-move', screenX, screenY),
    dragEnd: () => ipcRenderer.send('mini:drag-end'),
    pushState: (state) => ipcRenderer.send('mini:push-state', state),
    onCommand: (callback) => {
      const listener = (_event: Electron.IpcRendererEvent, command: import('../shared/types').MiniCommand): void =>
        callback(command)
      ipcRenderer.on('mini:command', listener)
      return () => ipcRenderer.removeListener('mini:command', listener)
    }
  }
}

contextBridge.exposeInMainWorld('wavezz', api)
