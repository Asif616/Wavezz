import type { CSSProperties } from 'react'
import { cn } from '../lib/format'

interface SliderProps {
  value: number
  max: number
  onSeek: (value: number) => void
  className?: string
  ariaLabel: string
  disabled?: boolean
}

export function Slider({ value, max, onSeek, className, ariaLabel, disabled }: SliderProps) {
  const safeMax = max > 0 ? max : 1
  const clamped = Math.min(Math.max(0, value), safeMax)
  const pct = (clamped / safeMax) * 100

  return (
    <input
      type="range"
      className={cn('wz-range', className)}
      min={0}
      max={safeMax}
      step={0.1}
      value={clamped}
      disabled={disabled}
      aria-label={ariaLabel}
      style={{ '--fill': `${pct}%` } as CSSProperties}
      onChange={(event) => onSeek(Number(event.target.value))}
      onPointerDown={(event) => event.currentTarget.setPointerCapture(event.pointerId)}
    />
  )
}
