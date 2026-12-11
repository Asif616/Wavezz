import { useEffect, useState } from 'react'
import {
  ArrowUpRight,
  ChevronDown,
  Disc3,
  HardDrive,
  History,
  Info,
  Keyboard,
  Trash2,
  X,
  type LucideIcon
} from 'lucide-react'
import type { AppInfo, UpdateInfo } from '@shared/types'
import { useUiStore } from '../store/uiStore'
import { usePlayerStore } from '../store/playerStore'
import { useCacheStore } from '../store/cacheStore'
import { cn, formatBytes } from '../lib/format'
import { viewRelease } from './UpdateDialog'
import { Toggle } from './Toggle'

const SHORTCUTS: Array<[string, string]> = [
  ['Space', 'Play / pause'],
  ['← / →', 'Seek 5 seconds'],
  ['Shift + ← / →', 'Seek 15 seconds'],
  ['Ctrl + ← / →', 'Previous / next track'],
  ['Ctrl + K', 'Search'],
  ['M', 'Mute'],
  ['S', 'Shuffle'],
  ['R', 'Repeat mode'],
  ['Q', 'Open queue']
]

type SettingsSectionId = 'widget' | 'history' | 'storage' | 'shortcuts' | 'about'

const SECTIONS: Array<{ id: SettingsSectionId; label: string; icon: LucideIcon }> = [
  { id: 'widget', label: 'Mini Player Widget', icon: Disc3 },
  { id: 'history', label: 'Listening History', icon: History },
  { id: 'storage', label: 'Storage', icon: HardDrive },
  { id: 'shortcuts', label: 'Keyboard Shortcuts', icon: Keyboard },
  { id: 'about', label: 'About', icon: Info }
]

const CACHE_LIMITS = [
  { mb: 256, label: '256 MB' },
  { mb: 512, label: '512 MB' },
  { mb: 1024, label: '1 GB' },
  { mb: 2048, label: '2 GB' }
]

function SectionTitle({ icon: Icon, children }: { icon: LucideIcon; children: string }) {
  return (
    <div className="mb-2.5 flex items-center gap-2">
      <Icon size={14} className="text-primary/80" />
      <h3 className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-white/45">{children}</h3>
    </div>
  )
}

export function SettingsModal() {
  const open = useUiStore((s) => s.settingsOpen)
  const setOpen = useUiStore((s) => s.setSettingsOpen)
  const toast = useUiStore((s) => s.toast)
  const setMiniWidgetEnabled = useUiStore((s) => s.setMiniWidgetEnabled)
  const recentCount = usePlayerStore((s) => s.recent.length)
  const clearRecent = usePlayerStore((s) => s.clearRecent)

  const [section, setSection] = useState<SettingsSectionId>('widget')
  const [info, setInfo] = useState<AppInfo | null>(null)
  const [checking, setChecking] = useState(false)
  const [update, setUpdate] = useState<UpdateInfo | null>(null)
  const [updateStatus, setUpdateStatus] = useState('')
  const [miniEnabled, setMiniEnabled] = useState(false)
  const [miniSaving, setMiniSaving] = useState(false)
  const [cacheEnabled, setCacheEnabled] = useState(true)
  const [cacheMaxMb, setCacheMaxMb] = useState(1024)
  const [cacheSaving, setCacheSaving] = useState(false)
  const cachedEntries = useCacheStore((s) => s.entries)
  const cachedBytes = cachedEntries.reduce((sum, entry) => sum + entry.bytes, 0)
  const clearCache = useCacheStore((s) => s.clear)

  async function checkForUpdate(): Promise<void> {
    setChecking(true)
    setUpdate(null)
    setUpdateStatus('Checking for updates…')
    try {
      const result = await window.wavezz.app.checkForUpdate(true)
      setUpdate(result)
      setUpdateStatus(result ? `Wavezz ${result.version} is available.` : 'Wavezz is up to date.')
    } catch {
      setUpdateStatus('Could not check GitHub. Try again when you’re online.')
    } finally {
      setChecking(false)
    }
  }

  async function toggleMiniWidget(value: boolean): Promise<void> {
    const previous = miniEnabled
    setMiniEnabled(value)
    setMiniWidgetEnabled(value)
    setMiniSaving(true)
    try {
      await window.wavezz.settings.set({ miniWidgetEnabled: value })
    } catch {
      setMiniEnabled(previous)
      setMiniWidgetEnabled(previous)
      toast('Could not save the mini widget setting.', 'error')
    } finally {
      setMiniSaving(false)
    }
  }

  async function toggleCache(value: boolean): Promise<void> {
    const previous = cacheEnabled
    setCacheEnabled(value)
    setCacheSaving(true)
    try {
      await window.wavezz.settings.set({ cacheEnabled: value })
    } catch {
      setCacheEnabled(previous)
      toast('Could not save the caching setting.', 'error')
    } finally {
      setCacheSaving(false)
    }
  }

  async function setCacheLimit(mb: number): Promise<void> {
    const previous = cacheMaxMb
    setCacheMaxMb(mb)
    setCacheSaving(true)
    try {
      await window.wavezz.settings.set({ cacheMaxMb: mb })
    } catch {
      setCacheMaxMb(previous)
      toast('Could not save the cache size limit.', 'error')
    } finally {
      setCacheSaving(false)
    }
  }

  useEffect(() => {
    if (!open) return
    setSection('widget')
    let cancelled = false
    window.wavezz.app.info()
      .then((appInfo) => { if (!cancelled) setInfo(appInfo) })
      .catch(() => {})
    void useCacheStore.getState().load(true)
    window.wavezz.settings.get()
      .then((settings) => {
        if (cancelled) return
        setMiniEnabled(settings.miniWidgetEnabled ?? false)
        setMiniWidgetEnabled(settings.miniWidgetEnabled ?? false)
        setCacheEnabled(settings.cacheEnabled ?? true)
        setCacheMaxMb(settings.cacheMaxMb ?? 1024)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  if (!open) return null

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/65 p-6 backdrop-blur-sm animate-fade" onClick={() => setOpen(false)}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Settings"
        onClick={(event) => event.stopPropagation()}
        className="flex h-[min(680px,90vh)] w-[min(980px,95vw)] flex-col overflow-hidden rounded-2xl border border-white/[0.09] bg-[#121017] shadow-2xl shadow-black/70 animate-in"
      >
        <header className="flex shrink-0 items-center justify-between border-b border-white/[0.06] px-5 py-4">
          <div>
            <h2 className="font-display text-[19px] font-semibold text-white">Settings</h2>
            <p className="mt-0.5 text-[10.5px] text-white/30">Wavezz desktop</p>
          </div>
          <button onClick={() => setOpen(false)} className="icon-btn h-8 w-8" aria-label="Close settings">
            <X size={16} />
          </button>
        </header>

        <div className="flex min-h-0 flex-1">
          <nav aria-label="Settings sections" className="w-[214px] shrink-0 space-y-1 border-r border-white/[0.06] p-3">
            {SECTIONS.map(({ id, label, icon: Icon }) => {
              const active = section === id
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setSection(id)}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-[13px] font-medium transition-colors',
                    active
                      ? 'bg-primary/[0.13] text-primary'
                      : 'text-white/50 hover:bg-white/[0.045] hover:text-white/85'
                  )}
                >
                  <Icon size={17} strokeWidth={active ? 2.2 : 1.8} aria-hidden="true" />
                  {label}
                </button>
              )
            })}
          </nav>

          <div className="app-scroll min-h-0 min-w-0 flex-1 overflow-y-auto px-6 py-5">
            {section === 'widget' && (
              <section aria-label="Mini player widget">
                <SectionTitle icon={Disc3}>Mini player widget</SectionTitle>
                <div className="panel flex flex-wrap items-center justify-between gap-3 p-4">
                  <div className="min-w-0 max-w-[420px]">
                    <p className="text-[12.5px] font-medium text-white/80">Floating mini widget</p>
                    <p className="mt-1 text-[11px] leading-relaxed text-white/50">
                      When on, minimizing Wavezz during playback shows a small floating player instead of only the
                      taskbar icon. Click the disc to expand the full controls; use Open Full App to bring Wavezz back.
                    </p>
                  </div>
                  <Toggle
                    checked={miniEnabled}
                    disabled={miniSaving}
                    onChange={(value) => void toggleMiniWidget(value)}
                    label="Floating mini widget"
                  />
                </div>
                <div className="mt-3 grid gap-2 text-[11px] text-white/50">
                  <p className="flex items-center gap-2">
                    <Disc3 size={14} className="shrink-0 text-primary/80" aria-hidden="true" />
                    Spinning disc while playing — play/pause badge in the corner.
                  </p>
                  <p className="flex items-center gap-2">
                    <ChevronDown size={14} className="shrink-0 text-primary/80" aria-hidden="true" />
                    Collapsible between the disc and the full controls card.
                  </p>
                  <p className="flex items-center gap-2">
                    <ArrowUpRight size={14} className="shrink-0 text-primary/80" aria-hidden="true" />
                    Drag it anywhere on screen, or jump back to the full app anytime.
                  </p>
                </div>
                <p role="status" className="mt-3 text-[11px] text-white/35">
                  {miniEnabled
                    ? 'On — minimize Wavezz while a track is loaded to see the widget.'
                    : 'Off — minimizing Wavezz behaves as normal.'}
                </p>
              </section>
            )}

            {section === 'history' && (
              <section aria-label="Listening history">
                <SectionTitle icon={History}>Listening history</SectionTitle>
                <div className="panel flex flex-wrap items-center justify-between gap-3 p-4">
                  <p className="text-[11px] text-white/55">Clears this device’s history without changing your queue or playlists.</p>
                  <button className="btn-ghost px-3 py-2 text-[11px]" disabled={!recentCount} onClick={() => {
                    try {
                      clearRecent()
                      toast('Recently played cleared', 'success')
                    } catch {
                      toast('Could not clear recently played.', 'error')
                    }
                  }}><Trash2 size={13} aria-hidden="true" /> Clear recently played</button>
                </div>
              </section>
            )}

            {section === 'storage' && (
              <section aria-label="Storage and cache">
                <SectionTitle icon={HardDrive}>Storage and cache</SectionTitle>
                <div className="panel flex flex-wrap items-center justify-between gap-3 p-4">
                  <div className="min-w-0 max-w-[420px]">
                    <p className="text-[12.5px] font-medium text-white/80">Cache songs on this device</p>
                    <p className="mt-1 text-[11px] leading-relaxed text-white/50">
                      Songs you play are saved locally so they start instantly and keep playing offline.
                      Currently using {formatBytes(cachedBytes)} across {cachedEntries.length} {cachedEntries.length === 1 ? 'song' : 'songs'}.
                    </p>
                  </div>
                  <Toggle
                    checked={cacheEnabled}
                    disabled={cacheSaving}
                    onChange={(value) => void toggleCache(value)}
                    label="Cache songs on this device"
                  />
                </div>
                <div className="panel mt-3 flex flex-wrap items-center justify-between gap-3 p-4">
                  <div className="min-w-0">
                    <p className="text-[12.5px] font-medium text-white/80">Cache size limit</p>
                    <p className="mt-1 text-[11px] leading-relaxed text-white/50">Oldest songs are removed first when the limit is reached.</p>
                  </div>
                  <div className="flex flex-wrap gap-1.5" role="group" aria-label="Cache size limit">
                    {CACHE_LIMITS.map(({ mb, label }) => (
                      <button
                        key={mb}
                        type="button"
                        aria-pressed={cacheMaxMb === mb}
                        disabled={!cacheEnabled || cacheSaving}
                        onClick={() => void setCacheLimit(mb)}
                        className={cn(
                          'rounded-lg px-2.5 py-1.5 text-[11px] font-medium transition-colors disabled:opacity-40',
                          cacheMaxMb === mb ? 'bg-primary/15 text-primary' : 'bg-white/[0.045] text-white/55 hover:text-white'
                        )}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="panel mt-3 flex flex-wrap items-center justify-between gap-3 p-4">
                  <p className="text-[11px] text-white/55">Frees space by deleting every cached song. Played songs will be downloaded again when played.</p>
                  <button className="btn-ghost px-3 py-2 text-[11px]" disabled={!cachedEntries.length} onClick={() => void clearCache()}>
                    <Trash2 size={13} aria-hidden="true" /> Clear cache
                  </button>
                </div>
              </section>
            )}

            {section === 'shortcuts' && (
              <section aria-label="Keyboard shortcuts">
                <SectionTitle icon={Keyboard}>Keyboard shortcuts</SectionTitle>
                <div className="panel divide-y divide-white/[0.045] px-4 py-1">
                  {SHORTCUTS.map(([keys, action]) => (
                    <div key={keys} className="flex items-center justify-between gap-4 py-2">
                      <span className="text-[11.5px] text-white/45">{action}</span>
                      <kbd className="rounded-md border border-white/10 bg-white/[0.035] px-2 py-1 text-[9.5px] font-medium text-white/50">
                        {keys}
                      </kbd>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {section === 'about' && (
              <section aria-label="About">
                <SectionTitle icon={Info}>About</SectionTitle>
                <div className="panel grid grid-cols-2 gap-x-4 gap-y-2.5 p-4 text-[10.5px]">
                  <span className="text-white/28">Wavezz</span>
                  <span className="text-right text-white/55">{info?.version ?? '—'}</span>
                  <span className="text-white/28">Electron</span>
                  <span className="text-right text-white/55">{info?.electron ?? '—'}</span>
                  <span className="text-white/28">Chromium</span>
                  <span className="text-right text-white/55">{info?.chrome ?? '—'}</span>
                  <span className="text-white/28">Node</span>
                  <span className="text-right text-white/55">{info?.node ?? '—'}</span>
                </div>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <button type="button" className="btn-ghost px-3 py-2 text-[11px]" disabled={checking} onClick={() => void checkForUpdate()}>Check for updates</button>
                  <p role="status" className="text-[11px] text-white/65">{updateStatus}</p>
                  {update && <button type="button" className="flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline"
                    onClick={() => viewRelease(update.version)}>View release <ArrowUpRight size={13} aria-hidden="true" /></button>}
                </div>
              </section>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
