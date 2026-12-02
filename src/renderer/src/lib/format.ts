export const DEFAULT_ACCENT = [199, 189, 235] as const

export function formatTime(seconds?: number | null): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds < 0) return '0:00'
  const total = Math.floor(seconds)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
  return `${m}:${String(s).padStart(2, '0')}`
}

export function formatTrackDuration(seconds?: number | null): string {
  if (!seconds || seconds <= 0) return '—'
  return formatTime(seconds)
}

export function cn(...parts: Array<string | false | null | undefined>): string {
  return parts.filter(Boolean).join(' ')
}

export function artistLine(artists: string[]): string {
  return artists.filter(Boolean).join(', ')
}
