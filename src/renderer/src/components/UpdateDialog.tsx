import { useEffect, useRef, useState } from 'react'
import { Check, Download, RotateCcw, Sparkles, X } from 'lucide-react'
import type { DownloadedUpdate, UpdateInfo } from '@shared/types'
import { useUiStore } from '../store/uiStore'
import { formatBytes } from '../lib/format'
import { friendlyMessage } from '../lib/errors'

export function viewRelease(version: string): void {
  void window.wavezz.app.openRelease(version).catch(() => {
    useUiStore.getState().toast('Could not open the release in your browser.', 'error')
  })
}

type Phase = 'available' | 'downloading' | 'ready' | 'installing' | 'error'

export function UpdateDialog() {
  const toast = useUiStore((s) => s.toast)
  const [update, setUpdate] = useState<UpdateInfo | null>(null)
  const [downloaded, setDownloaded] = useState<DownloadedUpdate | null>(null)
  const [phase, setPhase] = useState<Phase>('available')
  const [progress, setProgress] = useState({ received: 0, total: 0 })
  const [error, setError] = useState('')
  // Session-only dismissal: the popup returns on the next launch until updated.
  const [dismissed, setDismissed] = useState(false)
  const cancelledRef = useRef(false)

  useEffect(() => {
    let active = true
    void (async () => {
      const [upd, dl] = await Promise.all([
        window.wavezz.app.checkForUpdate().catch(() => null),
        window.wavezz.app.downloadedUpdate().catch(() => null)
      ])
      if (!active) return
      if (dl && (!upd || dl.version === upd.version)) {
        setDownloaded(dl)
        setUpdate(upd ?? { version: dl.version, notes: [] })
        setPhase('ready')
        setProgress({ received: dl.bytes, total: dl.bytes })
      } else if (upd) {
        setUpdate(upd)
        setPhase('available')
      }
    })()
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    return window.wavezz.app.onUpdateProgress((event) => {
      if (event.phase === 'downloading') {
        setPhase((current) => (current === 'installing' ? current : 'downloading'))
        setProgress({ received: event.received ?? 0, total: event.total ?? 0 })
      } else if (event.phase === 'ready') {
        setDownloaded({ version: event.version, bytes: event.received ?? 0, downloadedAt: Date.now() })
        setProgress({ received: event.received ?? 0, total: event.total ?? event.received ?? 0 })
        setPhase((current) => (current === 'installing' ? current : 'ready'))
      } else if (event.phase === 'error') {
        setPhase((current) => (current === 'installing' ? current : 'error'))
        setError(event.message ?? 'The update could not be downloaded.')
      } else if (event.phase === 'cancelled') {
        setPhase((current) => (current === 'downloading' ? 'available' : current))
      }
    })
  }, [])

  useEffect(() => {
    if (!update || dismissed) return
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape' && phase !== 'installing') setDismissed(true)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [update, dismissed, phase])

  if (!update || dismissed) return null

  const percent = progress.total > 0 ? Math.min(100, Math.round((progress.received / progress.total) * 100)) : 0
  const notes = update.notes ?? []

  async function startDownload(): Promise<void> {
    if (!update) return
    cancelledRef.current = false
    setError('')
    setPhase('downloading')
    setProgress({ received: 0, total: update.asset?.size ?? 0 })
    try {
      const dl = await window.wavezz.app.downloadUpdate(update.version)
      setDownloaded(dl)
      setPhase('ready')
      setProgress({ received: dl.bytes, total: dl.bytes })
    } catch (err) {
      if (cancelledRef.current) {
        setPhase('available')
        return
      }
      setPhase('error')
      setError(friendlyMessage(err))
    }
  }

  async function cancelDownload(): Promise<void> {
    cancelledRef.current = true
    await window.wavezz.app.cancelUpdateDownload().catch(() => {})
    setPhase('available')
  }

  async function restartToInstall(): Promise<void> {
    if (!update) return
    setError('')
    setPhase('installing')
    try {
      await window.wavezz.app.installUpdate(update.version)
      // On success the main process quits and the installer relaunches the app.
    } catch (err) {
      setPhase('ready')
      setError(friendlyMessage(err))
      toast('Could not start the update installer.', 'error')
    }
  }

  const dismiss = (): void => {
    if (phase !== 'installing') setDismissed(true)
  }

  return (
    <div
      className="fixed inset-0 z-[110] flex items-center justify-center bg-black/65 p-6 backdrop-blur-sm animate-fade"
      onClick={dismiss}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={phase === 'ready' ? 'Update ready' : 'Update available'}
        onClick={(event) => event.stopPropagation()}
        className="flex w-[min(520px,95vw)] flex-col overflow-hidden rounded-2xl border border-white/[0.09] bg-[#121017] shadow-2xl shadow-black/70 animate-in"
      >
        <header className="flex items-start justify-between gap-4 px-5 pb-3 pt-5">
          <div className="flex items-center gap-3">
            <span className="grid size-10 place-items-center rounded-xl bg-primary/15 text-primary">
              {phase === 'ready' ? <RotateCcw size={18} aria-hidden="true" /> : <Sparkles size={18} aria-hidden="true" />}
            </span>
            <div>
              <h2 className="font-display text-[17px] font-semibold text-white">
                {phase === 'ready' ? 'Update ready' : 'Update available'}
              </h2>
              <p className="text-[11px] text-white/45">
                {phase === 'ready'
                  ? `Wavezz ${update.version} is downloaded and ready to install.`
                  : `Wavezz ${update.version} is available.`}
              </p>
            </div>
          </div>
          <button type="button" className="icon-btn size-8 shrink-0" aria-label="Dismiss update" title="Remind me next launch" onClick={dismiss} disabled={phase === 'installing'}>
            <X size={16} aria-hidden="true" />
          </button>
        </header>

        <div className="px-5 pb-2">
          <h3 className="mb-2 text-[10.5px] font-semibold uppercase tracking-[0.14em] text-white/40">What&apos;s new</h3>
          {notes.length ? (
            <ul className="app-scroll max-h-44 space-y-1.5 overflow-y-auto pr-1">
              {notes.map((note) => (
                <li key={note} className="flex items-start gap-2 text-[12.5px] leading-relaxed text-white/75">
                  <Check size={14} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" />
                  <span>{note}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-[12.5px] text-white/60">This release includes improvements and bug fixes.</p>
          )}
          {phase === 'available' && update.asset?.size ? (
            <p className="mt-2 text-[11px] text-white/35">Download size {formatBytes(update.asset.size)}</p>
          ) : null}
        </div>

        {phase === 'downloading' && (
          <div className="px-5 pb-1 pt-2">
            <div
              role="progressbar"
              aria-label="Update download progress"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={percent}
              className="h-1.5 overflow-hidden rounded-full bg-white/[0.08]"
            >
              <div className="h-full rounded-full bg-primary transition-[width] duration-200" style={{ width: `${percent}%` }} />
            </div>
            <p role="status" className="mt-2 text-[11px] text-white/50">
              Downloading… {formatBytes(progress.received)}
              {progress.total > 0 ? ` of ${formatBytes(progress.total)} (${percent}%)` : ''}
            </p>
          </div>
        )}

        {phase === 'ready' && (
          <p role="status" className="px-5 pb-1 pt-2 text-[12px] leading-relaxed text-white/60">
            Restart Wavezz to finish installing this update. Your music, playlists, and place in the current song are kept.
            {downloaded ? ` (${formatBytes(downloaded.bytes)})` : ''}
          </p>
        )}

        {phase === 'installing' && (
          <p role="status" className="px-5 pb-1 pt-2 text-[12px] text-white/60">Restarting to finish the update…</p>
        )}

        {phase === 'error' && error && (
          <p role="alert" className="px-5 pb-1 pt-2 text-[12px] text-red-200">{error}</p>
        )}

        <footer className="flex items-center justify-end gap-2 px-5 pb-5 pt-4">
          {phase === 'downloading' ? (
            <>
              <button type="button" className="btn-ghost" onClick={dismiss}>Later</button>
              <button type="button" className="btn-ghost" onClick={() => void cancelDownload()}>Cancel download</button>
            </>
          ) : phase === 'installing' ? (
            <button type="button" className="btn-primary" disabled>Restarting…</button>
          ) : phase === 'ready' ? (
            <>
              <button type="button" className="btn-ghost" onClick={dismiss}>Later</button>
              <button type="button" className="btn-primary" onClick={() => void restartToInstall()}>
                <RotateCcw size={15} aria-hidden="true" /> Restart now
              </button>
            </>
          ) : (
            <>
              <button type="button" className="btn-ghost" onClick={dismiss}>Later</button>
              <button type="button" className="btn-primary" onClick={() => void startDownload()}>
                <Download size={15} aria-hidden="true" /> {phase === 'error' ? 'Try again' : 'Update now'}
              </button>
            </>
          )}
        </footer>
      </div>
    </div>
  )
}
