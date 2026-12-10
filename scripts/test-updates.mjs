import assert from 'node:assert/strict'
import test from 'node:test'
import { createUpdateChecker, releaseUrl } from '../src/main/services/updates.ts'

test('stable releases use numeric version ordering and ignore prereleases', async (t) => {
  let release = { tag_name: 'v1.0.10' }
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json(release))
  const check = createUpdateChecker('1.0.9')
  assert.deepEqual(await check(), { version: '1.0.10' })
  release = { tag_name: 'v1.0.9' }
  assert.deepEqual(await check(), { version: '1.0.10' }, 'background checks reuse recent results')
  assert.equal(fetch.mock.callCount(), 1)
  assert.equal(await check(true), null)
  release = { tag_name: 'v1.1.0-beta.1', prerelease: true }
  assert.equal(await check(true), null)
})

test('only Wavezz release URLs are generated', () => {
  assert.equal(releaseUrl('1.0.10'), 'https://github.com/Asif616/Wavezz/releases/tag/v1.0.10')
  assert.throws(() => releaseUrl('https://example.com/'))
  assert.throws(() => releaseUrl('1.0.10\n'))
})
