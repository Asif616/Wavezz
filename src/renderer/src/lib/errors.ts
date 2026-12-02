export interface ParsedError {
  code: string
  message: string
}

const FRIENDLY: Record<string, string> = {
  UNAVAILABLE: 'This track is unavailable.',
  PRIVATE: 'That track is private.',
  AGE_RESTRICTED: 'That track is age-restricted and cannot be streamed.',
  GEO_BLOCKED: 'That track is not available in your region.',
  NETWORK: 'Could not connect. Check your internet connection and try again.',
  ENGINE_MISSING: 'Playback is unavailable. Reinstall Wavezz and try again.',
  ENGINE_FAILED: 'Could not start playback. Try again in a moment.',
  PLAYBACK_FAILED: 'That track could not be played.'
}

export function parseError(err: unknown): ParsedError {
  const raw = err instanceof Error ? err.message : String(err ?? 'Something went wrong.')
  const cleaned = raw.replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/i, '')
  const match = cleaned.match(/^([A-Z][A-Z_]{2,}):\s*([\s\S]*)$/)
  if (match) {
    const [, code, message] = match
    return { code, message: message || FRIENDLY[code] || cleaned }
  }
  return { code: 'ERROR', message: cleaned || 'Something went wrong.' }
}

export function friendlyMessage(err: unknown): string {
  const { code, message } = parseError(err)
  return FRIENDLY[code] ?? message
}
