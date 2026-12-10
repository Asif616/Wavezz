import { useEffect, useState } from 'react'
import { Copy, Minus, Square, X } from 'lucide-react'
import { BrandLogo } from './BrandLogo'
import { useUiStore } from '../store/uiStore'

export function Titlebar() {
  const [maximized, setMaximized] = useState(false)
  const miniWidgetEnabled = useUiStore((s) => s.miniWidgetEnabled)

  useEffect(() => {
    window.wavezz.win.isMaximized().then(setMaximized).catch(() => {})
    return window.wavezz.onWindowState((state) => setMaximized(state.maximized))
  }, [])

  return (
    <header
      className="drag-region relative z-[70] flex h-[38px] shrink-0 items-center border-b border-white/[0.055] bg-[#0c0b11]/85 pl-3 backdrop-blur-xl"
      onDoubleClick={() => window.wavezz.win.toggleMaximize()}
    >
      <div className="flex items-center gap-2">
        <BrandLogo className="h-[19px] w-[19px]" />
        <span className="font-display text-[12px] font-semibold tracking-[0.16em] text-white/55">WAVEZZ</span>
      </div>

      <div className="flex-1" />

      <div className="no-drag flex h-full items-stretch">
        <button
          onClick={() => window.wavezz.win.minimize()}
          className="grid w-[46px] place-items-center text-white/45 transition hover:bg-white/[0.06] hover:text-white"
          aria-label="Minimize"
          title={miniWidgetEnabled ? 'Minimize to mini widget' : undefined}
        >
          <Minus size={15} />
        </button>
        <button
          onClick={() => window.wavezz.win.toggleMaximize()}
          className="grid w-[46px] place-items-center text-white/45 transition hover:bg-white/[0.06] hover:text-white"
          aria-label={maximized ? 'Restore' : 'Maximize'}
        >
          {maximized ? <Copy size={13} /> : <Square size={12} />}
        </button>
        <button
          onClick={() => window.wavezz.win.close()}
          className="grid w-[46px] place-items-center text-white/45 transition hover:bg-[#c42b3d] hover:text-white"
          aria-label="Close"
        >
          <X size={15} />
        </button>
      </div>
    </header>
  )
}
