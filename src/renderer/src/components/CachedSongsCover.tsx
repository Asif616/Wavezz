import { HardDriveDownload } from 'lucide-react'
import { cn } from '../lib/format'

export function CachedSongsCover({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      data-cached-cover
      className={cn(
        'relative grid shrink-0 place-items-center overflow-hidden bg-[#1d2b26] text-emerald-300',
        className
      )}
    >
      <span className="absolute size-[84%] rounded-full border border-emerald-200/15" />
      <span className="absolute size-[66%] rounded-full border border-emerald-200/10" />
      <HardDriveDownload className="relative size-[40%]" strokeWidth={1.6} />
    </span>
  )
}
