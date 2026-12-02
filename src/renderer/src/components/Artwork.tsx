import { useState } from 'react'
import { Music2 } from 'lucide-react'
import { cn } from '../lib/format'

interface ArtworkProps {
  src?: string
  alt?: string
  className?: string
  rounded?: string
  iconSize?: number
}

export function Artwork({ src, alt = '', className, rounded = 'rounded-xl', iconSize = 20 }: ArtworkProps) {
  const [failed, setFailed] = useState(false)
  const showImage = Boolean(src) && !failed

  return (
    <div className={cn('relative shrink-0 overflow-hidden bg-white/[0.045]', rounded, className)}>
      {showImage ? (
        <img
          src={src}
          alt={alt}
          draggable={false}
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <div className="grid h-full w-full place-items-center text-white/25">
          <Music2 size={iconSize} strokeWidth={1.6} />
        </div>
      )}
    </div>
  )
}
