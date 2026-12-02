import { execFile } from 'node:child_process'
import { getEngineInfo } from './engine'

export type PlaybackErrorCode =
  | 'ENGINE_MISSING'
  | 'ENGINE_FAILED'
  | 'UNAVAILABLE'
  | 'PRIVATE'
  | 'AGE_RESTRICTED'
  | 'GEO_BLOCKED'
  | 'NETWORK'
  | 'PLAYBACK_FAILED'

export class PlaybackError extends Error {
  code: PlaybackErrorCode
  constructor(code: PlaybackErrorCode, message: string) {
    super(message)
    this.name = 'PlaybackError'
    this.code = code
  }
}

interface ResolvedStream {
  url: string
  expiresAt: number
}

const CACHE_TTL = 2 * 60 * 60 * 1000
const CACHE_MAX = 80

const cache = new Map<string, ResolvedStream>()
const inflight = new Map<string, Promise<ResolvedStream>>()

function classify(stderr: string, fallback: string): PlaybackError {
  const text = `${stderr}\n${fallback}`.toLowerCase()

  if (text.includes('sign in to confirm your age') || text.includes('age-restricted'))
    return new PlaybackError('AGE_RESTRICTED', 'This track is age-restricted and cannot be streamed.')
  if (text.includes('private video')) return new PlaybackError('PRIVATE', 'This track is private.')
  if (text.includes('not available in your country') || text.includes('geo-restricted'))
    return new PlaybackError('GEO_BLOCKED', 'This track is not available in your region.')
  if (
    text.includes('video unavailable') ||
    text.includes('this video is not available') ||
    text.includes('has been removed') ||
    text.includes('no video formats found')
  )
    return new PlaybackError('UNAVAILABLE', 'This track is unavailable on YouTube Music.')
  if (
    text.includes('timed out') ||
    text.includes('unable to download') ||
    text.includes('network') ||
    text.includes('getaddrinfo') ||
    text.includes('enotfound') ||
    text.includes('connection')
  )
    return new PlaybackError('NETWORK', 'Could not reach YouTube. Check your connection and try again.')

  return new PlaybackError('PLAYBACK_FAILED', 'This track could not be prepared for playback.')
}

function runYtDlp(videoId: string): Promise<ResolvedStream> {
  return getEngineInfo().then(
    (engine) =>
      new Promise<ResolvedStream>((resolve, reject) => {
        const args = [
          '--no-warnings',
          '--no-playlist',
          '--no-progress',
          '--skip-download',
          '--no-cache-dir',
          '--socket-timeout',
          '15',
          '--retries',
          '2',
          '-f',
          'bestaudio[ext=m4a]/bestaudio/best',
          '-g',
          `https://music.youtube.com/watch?v=${encodeURIComponent(videoId)}`
        ]

        execFile(
          engine.path,
          args,
          { timeout: 35000, windowsHide: true, maxBuffer: 8 * 1024 * 1024 },
          (error, stdout, stderr) => {
            if (error) {
              const err = error as NodeJS.ErrnoException
              if (err.code === 'ENOENT')
                return reject(new PlaybackError('ENGINE_MISSING', 'The stream engine could not be launched.'))
              if (err.code === 'ETIMEDOUT' || (error as any).killed)
                return reject(new PlaybackError('NETWORK', 'Timed out while preparing the stream.'))
              return reject(classify(String(stderr), String(stdout) || err.message))
            }

            const url = String(stdout)
              .split(/\r?\n/)
              .map((line) => line.trim())
              .find((line) => /^https:\/\/[^\s]+googlevideo\.com\//.test(line))

            if (!url) {
              return reject(classify(String(stderr), 'The stream engine returned no audio URL.'))
            }

            let expiresAt = Date.now() + CACHE_TTL
            try {
              const expire = Number(new URL(url).searchParams.get('expire'))
              if (Number.isFinite(expire) && expire > 0) {
                expiresAt = Math.min(expiresAt, expire * 1000 - 5 * 60 * 1000)
              }
            } catch {
              // keep default expiry
            }
            resolve({ url, expiresAt })
          }
        )
      })
  )
}

export async function resolveStream(videoId: string, force = false): Promise<ResolvedStream> {
  const hit = cache.get(videoId)
  if (!force && hit && hit.expiresAt > Date.now() + 60_000) return hit

  const pending = inflight.get(videoId)
  if (pending && !force) return pending

  const promise = runYtDlp(videoId)
    .then((stream) => {
      cache.set(videoId, stream)
      if (cache.size > CACHE_MAX) {
        const oldest = [...cache.entries()].sort((a, b) => a[1].expiresAt - b[1].expiresAt)[0]
        if (oldest) cache.delete(oldest[0])
      }
      return stream
    })
    .finally(() => {
      if (inflight.get(videoId) === promise) inflight.delete(videoId)
    })

  inflight.set(videoId, promise)
  return promise
}

export function invalidateStream(videoId: string): void {
  cache.delete(videoId)
  inflight.delete(videoId)
}

export function getCachedStream(videoId: string): ResolvedStream | undefined {
  const hit = cache.get(videoId)
  return hit && hit.expiresAt > Date.now() + 60_000 ? hit : undefined
}
