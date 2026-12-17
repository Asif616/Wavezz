import { app, BrowserWindow, Menu, screen, session } from 'electron'
import { join } from 'node:path'
import { registerIpc } from './ipc'
import {
  destroyMiniWidget,
  hideMiniWidget,
  initMiniWidget,
  resetMiniDismissed,
  showMiniWidget
} from './miniWidget'
import { audioProxy } from './services/audioProxy'
import { prepareEngine } from './services/engine'
import {
  getWindowBounds,
  initSettings,
  setWindowBounds,
  type WindowBounds
} from './services/settings'

const isDev = !app.isPackaged
const APP_ID = 'app.wavezz.desktop'

let mainWindow: BrowserWindow | null = null
let boundsTimer: NodeJS.Timeout | null = null

app.setName('Wavezz')
app.setAppUserModelId(APP_ID)

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.show()
    mainWindow.focus()
    hideMiniWidget()
  })
}

function safeBounds(saved: WindowBounds | undefined): WindowBounds {
  const fallback = { width: 1320, height: 860 }
  if (!saved) return fallback
  const area = screen.getDisplayMatching({
    x: saved.x ?? 0,
    y: saved.y ?? 0,
    width: saved.width,
    height: saved.height
  }).workArea

  const width = Math.min(Math.max(saved.width, 1000), area.width)
  const height = Math.min(Math.max(saved.height, 660), area.height)
  const visible =
    saved.x !== undefined &&
    saved.y !== undefined &&
    saved.x + 120 > area.x &&
    saved.y + 80 > area.y &&
    saved.x < area.x + area.width - 120 &&
    saved.y < area.y + area.height - 80

  return visible
    ? { x: saved.x, y: saved.y, width, height }
    : { width, height }
}

function trackWindowBounds(win: BrowserWindow): void {
  const save = (): void => {
    if (boundsTimer) clearTimeout(boundsTimer)
    boundsTimer = setTimeout(() => {
      if (!win || win.isDestroyed() || win.isMinimized()) return
      const maximized = win.isMaximized()
      const b = maximized ? win.getNormalBounds() : win.getBounds()
      setWindowBounds({ ...b, maximized })
    }, 400)
  }
  win.on('resize', save)
  win.on('move', save)
  win.on('maximize', () => {
    save()
    win.webContents.send('window:state', { maximized: true, focused: win.isFocused() })
  })
  win.on('unmaximize', () => {
    save()
    win.webContents.send('window:state', { maximized: false, focused: win.isFocused() })
  })
  win.on('focus', () => win.webContents.send('window:state', { maximized: win.isMaximized(), focused: true }))
  win.on('blur', () => win.webContents.send('window:state', { maximized: win.isMaximized(), focused: false }))
}

function installContentSecurityPolicy(): void {
  const policy = [
    "default-src 'self'",
    isDev ? "script-src 'self' 'unsafe-inline'" : "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data:",
    "media-src 'self' http://127.0.0.1:* blob:",
    isDev ? "connect-src 'self' ws://localhost:* http://localhost:*" : "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'"
  ].join('; ')

  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [policy]
      }
    })
  })
}

function createWindow(): void {
  const saved = getWindowBounds()
  const bounds = safeBounds(saved)

  mainWindow = new BrowserWindow({
    ...bounds,
    minWidth: 1000,
    minHeight: 660,
    show: false,
    frame: false,
    backgroundColor: '#0b0a0f',
    title: 'Wavezz',
    icon: app.isPackaged ? join(process.resourcesPath, 'icon.png') : join(app.getAppPath(), 'build/icon.png'),
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      backgroundThrottling: false,
      autoplayPolicy: 'no-user-gesture-required'
    }
  })

  trackWindowBounds(mainWindow)

  // Let the native focus change settle before checking widget visibility.
  mainWindow.on('blur', () => setImmediate(showMiniWidget))
  mainWindow.on('focus', () => {
    resetMiniDismissed()
    hideMiniWidget()
  })
  mainWindow.on('minimize', () => {
    resetMiniDismissed()
    showMiniWidget()
  })
  mainWindow.on('restore', () => hideMiniWidget())
  mainWindow.on('show', () => hideMiniWidget())

  mainWindow.once('ready-to-show', () => {
    if (!mainWindow) return
    if (saved?.maximized) mainWindow.maximize()
    mainWindow.show()
    mainWindow.focus()
  })

  mainWindow.on('closed', () => {
    destroyMiniWidget()
    mainWindow = null
  })

  if (isDev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

app.whenReady().then(async () => {
  initSettings()
  Menu.setApplicationMenu(null)
  installContentSecurityPolicy()

  session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => callback(false))

  await audioProxy.start().catch((err) => console.error('[main] audio proxy failed to start', err))
  initMiniWidget({
    getMainWindow: () => mainWindow,
    preloadPath: join(__dirname, '../preload/index.js'),
    iconPath: app.isPackaged ? join(process.resourcesPath, 'icon.png') : join(app.getAppPath(), 'build/icon.png'),
    isDev,
    rendererUrl: process.env['ELECTRON_RENDERER_URL'],
    appPath: app.getAppPath()
  })
  registerIpc(() => mainWindow)

  createWindow()

  prepareEngine().catch((err) => {
    console.error('[main] stream engine unavailable:', err?.message ?? err)
  })
})

app.on('window-all-closed', () => {
  app.quit()
})

app.on('before-quit', () => {
  destroyMiniWidget()
  void audioProxy.stop()
})
