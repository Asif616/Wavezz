import { useEffect, useState } from 'react'
import { ArrowUpRight, Download, X } from 'lucide-react'
import type { UpdateInfo } from '@shared/types'
import { useUiStore } from '../store/uiStore'

export function viewRelease(version: string): void {
  void window.wavezz.app.openRelease(version).catch(() => {
    useUiStore.getState().toast('Could not open the release in your browser.', 'error')
  })
}

export function UpdateNotice({ dismissedVersion }: { dismissedVersion?: string }) {
  const [update, setUpdate] = useState<UpdateInfo | null>(null)
  const [dismissed, setDismissed] = useState(dismissedVersion)

  useEffect(() => {
    let active = true
    void window.wavezz.app.checkForUpdate().then((result) => {
      if (active) setUpdate(result)
    }).catch(() => {})
    return () => { active = false }
  }, [])

  if (!update || update.version === dismissed) return null

  return (
    <aside aria-label="Wavezz update" className="flex shrink-0 items-center gap-3 border-b border-primary/15 bg-[#21192d] px-4 py-1.5 text-xs">
      <Download size={15} className="shrink-0 text-primary" aria-hidden="true" />
      <p role="status" className="flex-1 text-ink">Wavezz {update.version} is available.</p>
      <button type="button" className="flex items-center gap-1 px-2 py-1 font-semibold text-primary hover:underline" onClick={() => viewRelease(update.version)}>
        View release <ArrowUpRight size={14} aria-hidden="true" />
      </button>
      <button type="button" className="icon-btn size-7" aria-label="Dismiss update" title="Dismiss this version"
        onClick={() => {
          setDismissed(update.version)
          void window.wavezz.settings.set({ dismissedUpdateVersion: update.version }).catch(() => {})
        }}>
        <X size={15} aria-hidden="true" />
      </button>
    </aside>
  )
}
