import { BrowserWindow, screen } from 'electron'
import { join } from 'node:path'
import type { MiniPlayerSnapshot } from '../shared/types'
import {
  getMiniWidgetBounds,
  getSettings,
  setMiniWidgetBounds
} from './services/settings'

export const MINI_COLLAPSED = { width: 96, height: 96 }
export const MINI_EXPANDED = { width: 560, height: 172 }

// Disc geometry inside each window size, used to anchor expand/collapse so
// the disc stays put and collapse restores the exact pre-expand position.
const COLLAPSED_DISC_CENTER = { x: 42, y: 42 }
const EXPANDED_DISC_CENTER = { x: 74, y: 75 }

interface MiniWidgetOptions {
  getMainWindow: () => BrowserWindow | null
  preloadPath: string
  iconPath: string
  isDev: boolean
  rendererUrl?: string
  appPath: string
}

let options: MiniWidgetOptions | null = null
let widget: BrowserWindow | null = null
let snapshot: MiniPlayerSnapshot | null = null
let expanded = false
let dismissed = false
let boundsTimer: NodeJS.Timeout | null = null
let dragOffset: { x: number; y: number } | null = null
let savedCollapsedPos: { x: number; y: number } | null = null
let resizeToken = 0

export function initMiniWidget(opts: MiniWidgetOptions): void {
  options = opts
}

export function getMiniWindow(): BrowserWindow | null {
  return widget && !widget.isDestroyed() ? widget : null
}

function sizeFor(isExpanded: boolean): { width: number; height: number } {
  return isExpanded ? MINI_EXPANDED : MINI_COLLAPSED
}

function clampToWorkArea(
  x: number,
  y: number,
  width: number,
  height: number
): { x: number; y: number } {
  const display = screen.getDisplayNearestPoint({
    x: Math.round(x + width / 2),
    y: Math.round(y + height / 2)
  })
  const area = display.workArea
  // BrowserWindow.setPosition/setBounds reject fractional coordinates, and
  // pointer screen coords can be fractional during a drag — always round.
  return {
    x: Math.round(Math.min(Math.max(x, area.x), Math.max(area.x, area.x + area.width - width))),
    y: Math.round(Math.min(Math.max(y, area.y), Math.max(area.y, area.y + area.height - height)))
  }
}

function defaultPosition(width: number, height: number): { x: number; y: number } {
  const area = screen.getPrimaryDisplay().workArea
  return { x: area.x + area.width - width - 24, y: area.y + area.height - height - 24 }
}

function persistBounds(): void {
  if (!widget || widget.isDestroyed()) return
  // While expanded, the collapsed "home" position is the position worth
  // remembering — persisting the expanded card's bounds here is what made
  // the disc reappear near screen center after Open Full App.
  if (expanded && savedCollapsedPos) {
    setMiniWidgetBounds({
      x: savedCollapsedPos.x,
      y: savedCollapsedPos.y,
      ...MINI_COLLAPSED,
      expanded: false
    })
    return
  }
  const b = widget.getBounds()
  setMiniWidgetBounds({ ...b, expanded })
}

function schedulePersist(): void {
  if (boundsTimer) clearTimeout(boundsTimer)
  boundsTimer = setTimeout(persistBounds, 400)
}

function broadcast(): void {
  if (!widget || widget.isDestroyed() || !snapshot) return
  const state: MiniPlayerSnapshot = { ...snapshot, expanded }
  widget.webContents.send('mini:state', state)
}

export function getMiniSnapshot(): MiniPlayerSnapshot | null {
  if (!snapshot) return null
  return { ...snapshot, expanded }
}

export function sendMiniSnapshotTo(sender: Electron.WebContents): void {
  if (!snapshot || sender.isDestroyed()) return
  sender.send('mini:state', { ...snapshot, expanded })
}

function createMiniWindow(): BrowserWindow | null {
  if (!options) return null
  if (widget && !widget.isDestroyed()) return widget

  const saved = getMiniWidgetBounds()
  const { width, height } = sizeFor(false)
  // Bounds persisted while expanded describe the card, not the disc: invert
  // the disc-center anchor to recover where the collapsed disc belongs.
  const fallback = defaultPosition(width, height)
  const rawX =
    saved?.x !== undefined
      ? saved.expanded
        ? saved.x + EXPANDED_DISC_CENTER.x - COLLAPSED_DISC_CENTER.x
        : saved.x
      : fallback.x
  const rawY =
    saved?.y !== undefined
      ? saved.expanded
        ? saved.y + EXPANDED_DISC_CENTER.y - COLLAPSED_DISC_CENTER.y
        : saved.y
      : fallback.y
  const { x, y } = clampToWorkArea(rawX, rawY, width, height)

  widget = new BrowserWindow({
    x,
    y,
    width,
    height,
    show: false,
    frame: false,
    transparent: true,
    resizable: false,
    movable: true,
    fullscreenable: false,
    maximizable: false,
    minimizable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    hasShadow: false,
    backgroundColor: '#00000000',
    title: 'Wavezz Mini Player',
    icon: options.iconPath,
    webPreferences: {
      preload: options.preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      backgroundThrottling: false,
      autoplayPolicy: 'no-user-gesture-required'
    }
  })

  widget.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
  widget.on('move', schedulePersist)
  widget.webContents.on('did-finish-load', broadcast)
  widget.on('closed', () => {
    widget = null
  })

  if (options.isDev && options.rendererUrl) {
    void widget.loadURL(`${options.rendererUrl.replace(/\/$/, '')}/widget.html`)
  } else {
    void widget.loadFile(join(options.appPath, 'out/renderer/widget.html'))
  }

  return widget
}

function animateBoundsTo(
  target: { x: number; y: number; width: number; height: number },
  durationMs = 200
): void {
  if (!widget || widget.isDestroyed()) return
  const token = ++resizeToken
  const from = widget.getBounds()
  const start = Date.now()
  const step = (): void => {
    if (token !== resizeToken || !widget || widget.isDestroyed()) return
    const t = Math.min(1, (Date.now() - start) / durationMs)
    const eased = 1 - Math.pow(1 - t, 3)
    try {
      widget.setBounds({
        x: Math.round(from.x + (target.x - from.x) * eased),
        y: Math.round(from.y + (target.y - from.y) * eased),
        width: Math.round(from.width + (target.width - from.width) * eased),
        height: Math.round(from.height + (target.height - from.height) * eased)
      })
    } catch {
      return
    }
    if (t < 1) {
      setTimeout(step, 16)
    } else {
      persistBounds()
    }
  }
  step()
}

export function setMiniExpanded(value: boolean): void {
  const wasExpanded = expanded
  expanded = value
  if (!widget || widget.isDestroyed()) return
  const { width, height } = sizeFor(value)
  const b = widget.getBounds()

  let targetX: number
  let targetY: number
  if (value) {
    // Remember where the collapsed disc is; anchor the expanded card so its
    // disc lands exactly on the collapsed disc (clamped to the work area).
    if (!wasExpanded) savedCollapsedPos = { x: b.x, y: b.y }
    const origin = savedCollapsedPos ?? { x: b.x, y: b.y }
    targetX = origin.x + COLLAPSED_DISC_CENTER.x - EXPANDED_DISC_CENTER.x
    targetY = origin.y + COLLAPSED_DISC_CENTER.y - EXPANDED_DISC_CENTER.y
  } else {
    // Collapse returns to the exact pre-expand position.
    const origin = savedCollapsedPos ?? { x: b.x, y: b.y }
    targetX = origin.x
    targetY = origin.y
    savedCollapsedPos = null
  }

  const clamped = clampToWorkArea(targetX, targetY, width, height)
  animateBoundsTo({ x: clamped.x, y: clamped.y, width, height })
  broadcast()
}

export function showMiniWidget(): void {
  if (!getSettings().miniWidgetEnabled) return
  if (!snapshot?.current) return
  if (dismissed) return
  const main = options?.getMainWindow() ?? null
  if (!main || main.isDestroyed()) return
  if (!main.isMinimized() && (!main.isVisible() || main.isFocused())) return

  const win = createMiniWindow()
  if (!win || win.isVisible()) return
  resizeToken++
  expanded = false
  const { width, height } = sizeFor(false)
  // If the widget was hidden while expanded (e.g. Open Full App), the window
  // still sits at the expanded card's position — put the disc back home.
  const home = savedCollapsedPos
  savedCollapsedPos = null
  const b = win.getBounds()
  const { x, y } = clampToWorkArea(home?.x ?? b.x, home?.y ?? b.y, width, height)
  win.setBounds({ x, y, width, height })
  // Keep the app the user just switched to in the foreground.
  win.showInactive()
  broadcast()
}

export function hideMiniWidget(): void {
  if (widget && !widget.isDestroyed() && widget.isVisible()) {
    persistBounds()
    widget.hide()
  }
}

export function dismissMiniWidget(): void {
  dismissed = true
  hideMiniWidget()
}

export function resetMiniDismissed(): void {
  dismissed = false
}

export function destroyMiniWidget(): void {
  if (boundsTimer) {
    clearTimeout(boundsTimer)
    boundsTimer = null
  }
  if (widget && !widget.isDestroyed()) {
    persistBounds()
    widget.destroy()
  }
  widget = null
}

export function openFullAppFromMini(): void {
  const main = options?.getMainWindow() ?? null
  hideMiniWidget()
  dismissed = false
  if (!main || main.isDestroyed()) return
  if (main.isMinimized()) main.restore()
  main.show()
  main.focus()
}

export function cacheMiniSnapshot(next: MiniPlayerSnapshot): void {
  const wasEmpty = !snapshot?.current
  snapshot = next
  broadcast()
  // A track started (or became available) while Wavezz was in the background.
  if (wasEmpty && next.current) {
    dismissed = false
    showMiniWidget()
  }
}

export function handleMiniSettingsChanged(): void {
  const enabled = getSettings().miniWidgetEnabled
  if (!enabled) {
    dismissed = false
    hideMiniWidget()
    return
  }
  showMiniWidget()
}

export function isMiniWidgetVisible(): boolean {
  return Boolean(widget && !widget.isDestroyed() && widget.isVisible())
}

// Manual dragging for the collapsed disc: the renderer tracks pointer
// movement (so a click reliably expands) and asks main to move the window.
export function beginMiniDrag(screenX: number, screenY: number): void {
  if (!widget || widget.isDestroyed() || !widget.isVisible()) return
  const [wx, wy] = widget.getPosition()
  dragOffset = { x: screenX - wx, y: screenY - wy }
}

export function dragMiniTo(screenX: number, screenY: number): void {
  if (!widget || widget.isDestroyed() || !dragOffset) return
  try {
    const { width, height } = widget.getBounds()
    const { x, y } = clampToWorkArea(screenX - dragOffset.x, screenY - dragOffset.y, width, height)
    widget.setPosition(Math.round(x), Math.round(y))
  } catch {
    // A failed drag move must never crash the main process.
  }
}

export function endMiniDrag(): void {
  dragOffset = null
  persistBounds()
}
