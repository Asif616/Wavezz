/**
 * Single audio element for the whole application.
 * Kept outside React so store actions can control it without re-render loops.
 */
export const audio = new Audio()
audio.preload = 'auto'
audio.volume = 0.8

// Exposed for diagnostics and the end-to-end smoke test.
;(window as unknown as Record<string, unknown>).__wavezzAudio = audio

export function safeSeek(seconds: number): void {
  try {
    if (Number.isFinite(seconds) && Number.isFinite(audio.duration) && audio.duration > 0) {
      audio.currentTime = Math.min(Math.max(0, seconds), Math.max(0, audio.duration - 0.05))
    }
  } catch {
    // seeking before metadata loads is a no-op
  }
}
