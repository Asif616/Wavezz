import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const requests = []
const settings = []
globalThis.window = {
  wavezz: {
    related: (id) => new Promise((resolve) => requests.push({ id, resolve })),
    settings: { set: async (patch) => settings.push(patch) }
  }
}
globalThis.Audio = class {}
globalThis.localStorage = { getItem: () => null, setItem: () => {} }
const { usePlayerStore: store } = createRequire(import.meta.url)('../src/renderer/src/store/playerStore.ts')
const get = store.getState
const track = (id) => ({ id, title: id, artists: [], duration: 180 })
const [a, b, c, d, e, f, g, manual] = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'manual'].map(track)
const nextUp = () => {
  const { order, queue, cursor } = get()
  return order.slice(cursor + 1).map((i) => queue[i].id)
}
const flush = () => new Promise(setImmediate)
const resolve = async (tracks) => {
  requests.at(-1).resolve(tracks)
  await flush()
}

get().playContext([a], 0)
get().handleEnded()
assert.equal(requests.length, 0)
assert.equal(get().isPlaying, false)

get().playRelated(a)
assert.equal(get().current.id, 'a')
assert.deepEqual(nextUp(), [])
get().playRelated(b)
requests.at(-2).resolve([e])
await resolve([f, b, f, g])
assert.equal(get().current.id, 'b')
assert.deepEqual(nextUp(), ['f', 'g'])

get().toggleKeepPlaying()
assert.deepEqual(settings.at(-1), { keepPlaying: true })
get().playContext([a, b, c, d], 0)
assert.equal(get().refillUpcoming(), false)
get().next(true)
const beforeRefill = requests.length
assert.equal(get().refillUpcoming(), true)
get().refillUpcoming()
assert.equal(requests.length, beforeRefill + 1)
get().playNext(manual)
await resolve([b, d, c, e, f, e])
assert.deepEqual(nextUp(), ['manual', 'c', 'd', 'e', 'f'])
for (let i = 0; i < 4; i++) get().handleEnded()
assert.equal(get().current.id, 'e')
assert(get().refillUpcoming())
await resolve([a, c, f, g])
assert.deepEqual(nextUp(), ['f', 'g'])

get().playContext([a], 0)
get().handleEnded()
assert.equal(get().isPlaying, false)
assert.equal(get().waitingForRelatedToken, get().requestToken)
await resolve([track('new-song')])
assert.equal(get().current.id, 'new-song')
assert.equal(get().isPlaying, true)

get().handleEnded()
get().toggleKeepPlaying()
await resolve([track('late-result')])
assert.deepEqual(nextUp(), [])
assert.equal(get().isPlaying, false)
assert.deepEqual(settings.at(-1), { keepPlaying: false })

get().toggleKeepPlaying()
get().playContext([a, c], 0)
get().refillUpcoming()
get().setProgress(42)
const playingToken = get().requestToken
get().clearQueue()
await resolve([track('discarded')])
assert.deepEqual(get().queue, [a])
assert.deepEqual(nextUp(), [])
assert.equal(get().current.id, 'a')
assert.equal(get().requestToken, playingToken)
assert.equal(get().progress, 42)
assert.equal(get().isPlaying, true)
assert.equal(get().refillUpcoming(), false)

get().playContext([a], 0)
get().cycleRepeat()
const requestsBeforeRepeat = requests.length
get().handleEnded()
assert.equal(get().current.id, 'a')
assert.equal(get().isPlaying, true)
get().cycleRepeat()
const restartToken = get().restartToken
get().handleEnded()
assert.equal(get().restartToken, restartToken + 1)
assert.equal(requests.length, requestsBeforeRepeat)

get().cycleRepeat()
get().handleEnded()
await resolve([a, b])
assert.equal(get().isPlaying, false)
assert.deepEqual(nextUp(), [])
assert.equal(get().refillUpcoming(), false)
console.log('PASS  Keep playing refills in batches, respects Play next and repeat, and handles stale or empty results')
