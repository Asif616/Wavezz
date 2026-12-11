import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { createAudioCache } from '../src/main/services/audioCache.ts'
import { createPlaybackSessionStore, sanitizeSession } from '../src/main/services/playbackSession.ts'

const track = (id, title = 'Song') => ({ id, title, artists: ['Artist'], duration: 180 })

function tempDir(t) {
  const dir = mkdtempSync(join(tmpdir(), 'wavezz-cache-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  return dir
}

function fakeFetch(bytes, headers = {}) {
  return async () => new Response(bytes, {
    headers: { 'content-type': 'audio/mp4', 'content-length': String(bytes.length), ...headers }
  })
}

test('audio cache downloads, serves complete files, and removes entries', async (t) => {
  const dir = tempDir(t)
  const bytes = new TextEncoder().encode('fake-audio-data')
  const cache = createAudioCache(join(dir, 'audio'), join(dir, 'audio', 'cache-index.json'), {
    resolve: async () => ({ url: 'https://example.test/stream.m4a', expiresAt: Date.now() + 1000 }),
    fetchFn: fakeFetch(bytes),
    getLimits: () => ({ enabled: true, maxBytes: 10 * 1024 * 1024 })
  })

  const song = track('abc123XYZ_')
  const saved = await cache.download(song)
  assert.equal(saved.bytes, bytes.length)
  assert.equal(saved.contentType, 'audio/mp4')
  assert.deepEqual(cache.list().map((entry) => entry.track.id), [song.id])

  const complete = cache.getComplete(song.id)
  assert.equal(complete.bytes, bytes.length)
  assert.match(complete.path, /\.m4a$/)
  assert.equal(existsSync(complete.path), true)

  cache.remove(song.id)
  assert.deepEqual(cache.list(), [])
  assert.equal(cache.getComplete(song.id), null)
})

test('audio cache evicts least recently played files over the limit', async (t) => {
  const dir = tempDir(t)
  const bytes = new TextEncoder().encode('0123456789') // 10 bytes each
  let maxBytes = 10 * 1024 * 1024
  const cache = createAudioCache(join(dir, 'audio'), join(dir, 'audio', 'cache-index.json'), {
    resolve: async () => ({ url: 'https://example.test/stream.m4a', expiresAt: Date.now() + 1000 }),
    fetchFn: fakeFetch(bytes),
    getLimits: () => ({ enabled: true, maxBytes })
  })

  await cache.download(track('aaaaaaaaaa', 'First'))
  maxBytes = 15 // room for only one 10-byte file once enforced
  await cache.download(track('bbbbbbbbbb', 'Second'))

  assert.deepEqual(cache.list().map((entry) => entry.track.id), ['bbbbbbbbbb'])
})

test('audio cache respects the disabled setting and rejects incomplete downloads', async (t) => {
  const dir = tempDir(t)
  let calls = 0
  const cache = createAudioCache(join(dir, 'audio'), join(dir, 'audio', 'cache-index.json'), {
    resolve: async () => ({ url: 'https://example.test/stream.m4a', expiresAt: Date.now() + 1000 }),
    fetchFn: async () => {
      calls++
      return new Response('short', { headers: { 'content-type': 'audio/mp4', 'content-length': '999' } })
    },
    getLimits: () => ({ enabled: false, maxBytes: 1024 })
  })
  assert.equal(await cache.download(track('cccccccccc')), null)
  assert.equal(calls, 0)

  const cache2 = createAudioCache(join(dir, 'audio2'), join(dir, 'audio2', 'cache-index.json'), {
    resolve: async () => ({ url: 'https://example.test/stream.m4a', expiresAt: Date.now() + 1000 }),
    fetchFn: async () => new Response('short', { headers: { 'content-type': 'audio/mp4', 'content-length': '999' } }),
    getLimits: () => ({ enabled: true, maxBytes: 1024 })
  })
  await assert.rejects(() => cache2.download(track('dddddddddd')))
  assert.deepEqual(cache2.list(), [])
  assert.equal(readdirSync(join(dir, 'audio2')).some((name) => name.includes('.part-')), false)
})

test('playback session survives a round trip and repairs a broken order', (t) => {
  const dir = tempDir(t)
  const store = createPlaybackSessionStore(join(dir, 'playback-session.json'))
  const a = track('aaaaaaaaaa')
  const b = track('bbbbbbbbbb')
  store.set({
    version: 1,
    queue: [a, b],
    order: [5, 5, 1], // broken on purpose
    cursor: 2,
    currentId: b.id,
    progress: 42.5,
    duration: 180,
    savedAt: 123
  })
  const loaded = store.get()
  assert.equal(loaded.currentId, b.id)
  assert.equal(loaded.queue[loaded.order[loaded.cursor]].id, b.id)
  assert.equal(loaded.progress, 42.5)
  assert.deepEqual([...loaded.order].sort(), [0, 1])

  store.clear()
  assert.equal(store.get(), null)
  assert.equal(sanitizeSession({ version: 1, queue: [] }), null)
  assert.equal(sanitizeSession('nope'), null)
  assert.equal(sanitizeSession({ version: 2, queue: [a] }), null)
})
