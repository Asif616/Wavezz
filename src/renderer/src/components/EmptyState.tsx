import { AlertCircle, SearchX } from 'lucide-react'
import type { ReactNode } from 'react'

export function EmptyState({
  title,
  description,
  icon,
  action
}: {
  title: string
  description?: string
  icon?: ReactNode
  action?: ReactNode
}) {
  return (
    <div className="flex flex-col items-center justify-center px-6 py-20 text-center">
      <div className="mb-4 grid h-14 w-14 place-items-center rounded-2xl border border-white/[0.07] bg-white/[0.03] text-white/30">
        {icon ?? <SearchX size={24} strokeWidth={1.6} />}
      </div>
      <p className="text-[15px] font-medium text-white/80">{title}</p>
      {description && <p className="mt-1.5 max-w-sm text-[12.5px] leading-relaxed text-white/38">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  )
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <EmptyState
      icon={<AlertCircle size={24} strokeWidth={1.6} />}
      title="Something went wrong"
      description={message}
      action={
        onRetry ? (
          <button onClick={onRetry} className="btn-ghost">
            Try again
          </button>
        ) : undefined
      }
    />
  )
}
