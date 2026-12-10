import { useEffect, useState } from 'react'
import { ArrowUpRight, History, Info, Keyboard, Trash2, X } from 'lucide-react'
import type { AppInfo, UpdateInfo } from '@shared/types'
import { useUiStore } from '../store/uiStore'
import { usePlayerStore } from '../store/playerStore'
import { viewRelease } from './UpdateNotice'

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

export function SettingsModal() {
  const open = useUiStore((s) => s.settingsOpen)
  const setOpen = useUiStore((s) => s.setSettingsOpen)
  const toast = useUiStore((s) => s.toast)
  const recentCount = usePlayerStore((s) => s.recent.length)
  const clearRecent = usePlayerStore((s) => s.clearRecent)

  const [info, setInfo] = useState<AppInfo | null>(null)
  const [checking, setChecking] = useState(false)
  const [update, setUpdate] = useState<UpdateInfo | null>(null)
  const [updateStatus, setUpdateStatus] = useState('')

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

  useEffect(() => {
    if (!open) return
    let cancelled = false
    window.wavezz.app.info()
      .then((appInfo) => { if (!cancelled) setInfo(appInfo) })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [open])

  if (!open) return null

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/65 p-6 backdrop-blur-sm animate-fade" onClick={() => setOpen(false)}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Settings"
        onClick={(event) => event.stopPropagation()}
        className="flex max-h-[86vh] w-full max-w-[560px] flex-col overflow-hidden rounded-2xl border border-white/[0.09] bg-[#121017] shadow-2xl shadow-black/70 animate-in"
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

        <div className="app-scroll min-h-0 flex-1 space-y-6 overflow-y-auto px-5 py-5">
          <section>
            <div className="mb-2.5 flex items-center gap-2">
              <History size={14} className="text-primary/80" />
              <h3 className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-white/45">Listening history</h3>
            </div>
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
          <section>
            <div className="mb-2.5 flex items-center gap-2">
              <Keyboard size={14} className="text-primary/80" />
              <h3 className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-white/35">Keyboard shortcuts</h3>
            </div>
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

          <section>
            <div className="mb-2.5 flex items-center gap-2">
              <Info size={14} className="text-primary/80" />
              <h3 className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-white/35">About</h3>
            </div>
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
        </div>
      </div>
    </div>
  )
}
