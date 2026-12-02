import type { LyricLine } from './types'

export function parseSyncedLyrics(lrc: string, duration: number): LyricLine[] {
  const offset = Number(lrc.match(/^\s*\[offset:([+-]?\d+)\]/im)?.[1] ?? 0) / 1000
  const cues = new Map<number, string>()
  for (const row of lrc.split(/\r?\n/)) {
    const tags = row.match(/^(?:\[\d{1,3}:[0-5]\d(?:\.\d{1,3})?\])+/)?.[0]
    if (!tags) continue
    const text = row.slice(tags.length).trim()
    for (const [, minutes, seconds, fraction] of tags.matchAll(/\[(\d+):(\d+)(?:\.(\d+))?\]/g)) {
      const at = Math.max(0, Number(minutes) * 60 + Number(seconds) + Number(`0.${fraction ?? '0'}`) + offset)
      if (at > duration + 2) continue
      const previous = cues.get(at)
      cues.set(at, previous && text && previous !== text ? `${previous}\n${text}` : text || previous || '')
    }
  }
  return [...cues].sort(([a], [b]) => a - b).map(([at, text]) => ({ at, text }))
}

/** Index of the last cue at or before the playhead, including blank cues. */
export function currentLyricIndex(lines: LyricLine[], progress: number): number {
  let low = 0
  let high = lines.length
  while (low < high) {
    const mid = (low + high) >>> 1
    if (lines[mid].at <= progress) low = mid + 1
    else high = mid
  }
  return low - 1
}
