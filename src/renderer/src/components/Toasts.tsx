import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react'
import { useUiStore } from '../store/uiStore'
import { cn } from '../lib/format'

export function Toasts() {
  const toasts = useUiStore((s) => s.toasts)
  const dismiss = useUiStore((s) => s.dismissToast)

  if (toasts.length === 0) return null

  return (
    <div className="pointer-events-none fixed bottom-[112px] right-5 z-[150] flex w-[330px] flex-col gap-2" aria-live="polite">
      {toasts.map((toast) => {
        const Icon = toast.kind === 'error' ? AlertCircle : toast.kind === 'success' ? CheckCircle2 : Info
        return (
          <div
            key={toast.id}
            className={cn(
              'pointer-events-auto flex items-start gap-3 rounded-xl border bg-[#17141f]/95 px-3.5 py-3 shadow-2xl shadow-black/50 backdrop-blur-xl animate-in',
              toast.kind === 'error'
                ? 'border-red-400/25'
                : toast.kind === 'success'
                  ? 'border-emerald-400/20'
                  : 'border-white/10'
            )}
          >
            <Icon
              size={16}
              className={cn(
                'mt-0.5 shrink-0',
                toast.kind === 'error' ? 'text-red-300' : toast.kind === 'success' ? 'text-emerald-300' : 'text-primary'
              )}
            />
            <p className="flex-1 text-[12.5px] leading-relaxed text-white/80">{toast.message}</p>
            <button
              onClick={() => dismiss(toast.id)}
              className="icon-btn -mr-1 -mt-1 h-6 w-6 shrink-0"
              aria-label="Dismiss notification"
            >
              <X size={13} />
            </button>
          </div>
        )
      })}
    </div>
  )
}
