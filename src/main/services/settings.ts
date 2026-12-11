import { app } from 'electron'
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { AppSettings, MiniWidgetBounds, RepeatMode } from '../../shared/types'
import { isReleaseVersion } from './updates'

export interface WindowBounds {
  x?: number
  y?: number
  width: number
  height: number
  maximized?: boolean
}

interface SettingsFile extends AppSettings {
  windowBounds?: WindowBounds
  miniWidgetBounds?: MiniWidgetBounds
}

const DEFAULTS: AppSettings = {
  volume: 0.8,
  muted: false,
  repeat: 'off',
  shuffle: false,
  keepPlaying: false,
  sidebarCollapsed: false,
  miniWidgetEnabled: false,
  recentSearches: [],
  cacheEnabled: true,
  cacheMaxMb: 1024
}

let filePath = ''
let data: SettingsFile = { ...DEFAULTS }

function sanitize(input: Partial<AppSettings>): Partial<AppSettings> {
  const out: Partial<AppSettings> = {}
  if (typeof input.volume === 'number' && Number.isFinite(input.volume)) {
    out.volume = Math.min(1, Math.max(0, input.volume))
  }
  if (typeof input.muted === 'boolean') out.muted = input.muted
  if (input.repeat === 'off' || input.repeat === 'all' || input.repeat === 'one') out.repeat = input.repeat
  if (typeof input.shuffle === 'boolean') out.shuffle = input.shuffle
  if (typeof input.keepPlaying === 'boolean') out.keepPlaying = input.keepPlaying
  if (typeof input.sidebarCollapsed === 'boolean') out.sidebarCollapsed = input.sidebarCollapsed
  if (typeof input.miniWidgetEnabled === 'boolean') out.miniWidgetEnabled = input.miniWidgetEnabled
  if (typeof input.cacheEnabled === 'boolean') out.cacheEnabled = input.cacheEnabled
  if (typeof input.cacheMaxMb === 'number' && Number.isFinite(input.cacheMaxMb)) {
    out.cacheMaxMb = Math.round(Math.min(8192, Math.max(64, input.cacheMaxMb)))
  }
  if (isReleaseVersion(input.dismissedUpdateVersion)) out.dismissedUpdateVersion = input.dismissedUpdateVersion
  if (Array.isArray(input.recentSearches)) {
    out.recentSearches = input.recentSearches
      .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
      .map((s) => s.trim())
      .slice(0, 8)
  }
  return out
}

function persist(): void {
  try {
    mkdirSync(dirname(filePath), { recursive: true })
    writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8')
  } catch (err) {
    console.error('[settings] could not save', err)
  }
}

export function initSettings(): void {
  filePath = join(app.getPath('userData'), 'settings.json')
  if (existsSync(filePath)) {
    try {
      const raw = JSON.parse(readFileSync(filePath, 'utf8')) as Partial<SettingsFile>
      data = {
        ...DEFAULTS,
        ...sanitize(raw),
        windowBounds: raw.windowBounds,
        miniWidgetBounds: raw.miniWidgetBounds
      }
    } catch (err) {
      console.error('[settings] could not read settings, using defaults', err)
      data = { ...DEFAULTS }
    }
  }
}

export function getSettings(): AppSettings {
  return {
    volume: data.volume,
    muted: data.muted,
    repeat: data.repeat as RepeatMode,
    shuffle: data.shuffle,
    keepPlaying: data.keepPlaying,
    sidebarCollapsed: data.sidebarCollapsed,
    miniWidgetEnabled: data.miniWidgetEnabled ?? false,
    recentSearches: [...data.recentSearches],
    dismissedUpdateVersion: data.dismissedUpdateVersion,
    cacheEnabled: data.cacheEnabled ?? true,
    cacheMaxMb: data.cacheMaxMb ?? 1024
  }
}

export function updateSettings(patch: Partial<AppSettings>): AppSettings {
  data = { ...data, ...sanitize(patch) }
  persist()
  return getSettings()
}

export function getWindowBounds(): WindowBounds | undefined {
  return data.windowBounds
}

export function setWindowBounds(bounds: WindowBounds): void {
  data.windowBounds = bounds
  persist()
}

export function getMiniWidgetBounds(): MiniWidgetBounds | undefined {
  return data.miniWidgetBounds
}

export function setMiniWidgetBounds(bounds: MiniWidgetBounds): void {
  const sane: MiniWidgetBounds = {
    width: Number.isFinite(bounds.width) ? bounds.width : 96,
    height: Number.isFinite(bounds.height) ? bounds.height : 96,
    expanded: bounds.expanded === true,
    ...(Number.isFinite(bounds.x) ? { x: bounds.x } : {}),
    ...(Number.isFinite(bounds.y) ? { y: bounds.y } : {})
  }
  data.miniWidgetBounds = sane
  persist()
}
