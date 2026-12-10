import { Heart } from 'lucide-react'
import { cn } from '../lib/format'

export function LikedSongsCover({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      data-liked-cover
      className={cn('relative grid shrink-0 place-items-center overflow-hidden bg-[#281f38] text-primary', className)}
    >
      <span className="absolute size-[84%] rounded-full border border-primary/15" />
      <span className="absolute size-[66%] rounded-full border border-primary/12" />
      <Heart className="relative size-[40%]" fill="currentColor" strokeWidth={1.4} />
    </span>
  )
}
