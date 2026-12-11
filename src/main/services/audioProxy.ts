import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http'
import { randomUUID } from 'node:crypto'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import type { AudioCacheService } from './audioCache'
import { PlaybackError, resolveStream } from './streamResolver'

const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36'

const PASS_HEADERS = [
  'content-type',
  'content-length',
  'content-range',
  'accept-ranges',
  'cache-control',
  'last-modified',
  'etag'
]

export class AudioProxy {
  cache: AudioCacheService | null = null
  private server: Server | null = null
  private port = 0
  private readonly tokens = new Map<string, string>()
  private readonly videoTokens = new Map<string, string>()

  async start(): Promise<void> {
    if (this.server) return
    this.server = createServer((req, res) => {
      this.handle(req, res).catch((err) => {
        console.error('[audio-proxy]', err)
        if (!res.headersSent) {
          res.writeHead(502, { 'content-type': 'text/plain' })
          res.end('Audio proxy error')
        } else {
          res.destroy()
        }
      })
    })

    await new Promise<void>((resolve, reject) => {
      this.server!.once('error', reject)
      this.server!.listen(0, '127.0.0.1', () => resolve())
    })

    const address = this.server.address()
    this.port = typeof address === 'object' && address ? address.port : 0
    console.log(`[audio-proxy] listening on 127.0.0.1:${this.port}`)
  }

  async stop(): Promise<void> {
    if (!this.server) return
    await new Promise<void>((resolve) => this.server!.close(() => resolve()))
    this.server = null
  }

  /** Stable local URL for a video id; safe to hand to the renderer. */
  urlFor(videoId: string): string {
    if (!this.port) throw new PlaybackError('ENGINE_FAILED', 'Audio proxy is not running.')
    let token = this.videoTokens.get(videoId)
    if (!token) {
      token = randomUUID().replace(/-/g, '')
      this.videoTokens.set(videoId, token)
      this.tokens.set(token, videoId)
    }
    return `http://127.0.0.1:${this.port}/audio/${token}`
  }

  private async serveCached(req: IncomingMessage, res: ServerResponse, cached: NonNullable<ReturnType<AudioCacheService['getComplete']>>): Promise<void> {
    const total = cached.bytes
    let start = 0
    let end = total - 1
    let partial = false

    const range = typeof req.headers.range === 'string' ? req.headers.range.trim() : ''
    const match = range.match(/^bytes=(\d*)-(\d*)$/)
    if (match) {
      const [, startText, endText] = match
      if (startText === '' && endText === '') {
        // invalid range: serve the whole file
      } else if (startText === '') {
        const suffix = Number(endText)
        if (!Number.isFinite(suffix) || suffix <= 0) {
          res.writeHead(416, { 'content-range': `bytes */${total}`, 'access-control-allow-origin': '*' })
          res.end()
          return
        }
        start = Math.max(0, total - suffix)
        partial = true
      } else {
        start = Number(startText)
        end = endText === '' ? total - 1 : Math.min(Number(endText), total - 1)
        if (!Number.isFinite(start) || start < 0 || start >= total || end < start) {
          res.writeHead(416, { 'content-range': `bytes */${total}`, 'access-control-allow-origin': '*' })
          res.end()
          return
        }
        partial = true
      }
    }

    const headers: Record<string, string | number> = {
      'content-type': cached.contentType,
      'accept-ranges': 'bytes',
      'content-length': end - start + 1,
      'cache-control': 'public, max-age=31536000, immutable'
    }
    if (partial) headers['content-range'] = `bytes ${start}-${end}/${total}`

    res.writeHead(partial ? 206 : 200, headers)
    if (req.method === 'HEAD') {
      res.end()
      return
    }
    this.cache?.touch(cached.entry.track.id)
    try {
      const stream = this.cache
        ? this.cache.createReadStream(cached.path, start, end)
        : Readable.from([])
      await pipeline(stream, res)
    } catch (err: any) {
      if (err?.name !== 'AbortError' && err?.code !== 'ERR_STREAM_PREMATURE_CLOSE') {
        console.error('[audio-proxy] cached stream failed:', err?.message ?? err)
      }
    }
  }

  private async handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    res.setHeader('Access-Control-Allow-Origin', '*')
    res.setHeader('Access-Control-Allow-Headers', 'Range, Content-Type')
    res.setHeader('Access-Control-Expose-Headers', 'Content-Range, Content-Length, Accept-Ranges')

    if (req.method === 'OPTIONS') {
      res.writeHead(204)
      res.end()
      return
    }

    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405)
      res.end()
      return
    }

    const url = new URL(req.url ?? '/', 'http://127.0.0.1')
    const match = url.pathname.match(/^\/audio\/([a-f0-9]{16,64})$/)
    if (!match) {
      res.writeHead(404)
      res.end()
      return
    }

    const videoId = this.tokens.get(match[1])
    if (!videoId) {
      res.writeHead(404)
      res.end()
      return
    }

    const cached = this.cache?.getComplete(videoId)
    if (cached) {
      await this.serveCached(req, res, cached)
      return
    }

    const range = typeof req.headers.range === 'string' ? req.headers.range : undefined
    const headers: Record<string, string> = {
      'user-agent': UA,
      accept: '*/*',
      'accept-encoding': 'identity',
      referer: 'https://music.youtube.com/'
    }
    if (range) headers.range = range

    const controller = new AbortController()
    req.on('close', () => controller.abort())

    let upstream: Response | null = null
    let stream = await resolveStream(videoId)

    const requestUpstream = async (): Promise<Response> => {
      return fetch(stream.url, {
        headers,
        signal: controller.signal,
        redirect: 'follow'
      })
    }

    upstream = await requestUpstream()

    if (upstream.status === 403 || upstream.status === 410 || upstream.status === 404) {
      // Signed URLs expire; force a fresh extraction and retry once.
      stream = await resolveStream(videoId, true)
      upstream = await requestUpstream()
    }

    if (!upstream.ok && upstream.status !== 206) {
      res.writeHead(upstream.status === 416 ? 416 : 502, {
        'content-type': 'text/plain',
        'access-control-allow-origin': '*'
      })
      res.end(`Upstream responded ${upstream.status}`)
      return
    }

    if (req.method === 'HEAD') {
      const total = upstream.headers.get('content-range')?.split('/')[1]
      res.writeHead(200, {
        'content-type': upstream.headers.get('content-type') ?? 'audio/mp4',
        'accept-ranges': 'bytes',
        ...(total ? { 'content-length': total } : {})
      })
      res.end()
      if (upstream.body) await upstream.body.cancel().catch(() => {})
      return
    }

    const outHeaders: Record<string, string> = {}
    for (const name of PASS_HEADERS) {
      const value = upstream.headers.get(name)
      if (value) outHeaders[name] = value
    }
    if (!outHeaders['accept-ranges']) outHeaders['accept-ranges'] = 'bytes'

    res.writeHead(upstream.status, outHeaders)

    if (!upstream.body) {
      res.end()
      return
    }

    try {
      await pipeline(Readable.fromWeb(upstream.body as any), res)
    } catch (err: any) {
      if (err?.name !== 'AbortError' && err?.code !== 'ERR_STREAM_PREMATURE_CLOSE') {
        console.error('[audio-proxy] stream failed:', err?.message ?? err)
      }
    }
  }
}

export const audioProxy = new AudioProxy()
