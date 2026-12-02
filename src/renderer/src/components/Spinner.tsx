import { Loader2 } from 'lucide-react'
import { cn } from '../lib/format'

export function Spinner({ size = 18, className }: { size?: number; className?: string }) {
  return <Loader2 size={size} className={cn('animate-spin', className)} strokeWidth={2} />
}
