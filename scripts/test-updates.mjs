import assert from 'node:assert/strict'
import test from 'node:test'
import { createUpdateChecker, findUpdateAsset, parseReleaseNotes, releaseUrl } from '../src/main/services/updates.ts'

test('stable releases use numeric version ordering and ignore prereleases', async (t) => {
  let release = { tag_name: 'v1.0.10' }
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json(release))
  const check = createUpdateChecker('1.0.9')
  assert.deepEqual(await check(), { version: '1.0.10', notes: [] })
  release = { tag_name: 'v1.0.9' }
  assert.deepEqual(await check(), { version: '1.0.10', notes: [] }, 'background checks reuse recent results')
  assert.equal(fetch.mock.callCount(), 1)
  assert.equal(await check(true), null)
  release = { tag_name: 'v1.1.0-beta.1', prerelease: true }
  assert.equal(await check(true), null)
})

test('checker surfaces notes, publish date, and the installer asset', async (t) => {
  const release = {
    tag_name: 'v1.0.3',
    draft: false,
    prerelease: false,
    published_at: '2026-12-11T00:00:00Z',
    body: "## What's new\n- Resume where you left off\n- Cached Songs in Library\n\n## Fixes\n- A crash fix",
    assets: [
      {
        name: 'Wavezz-Setup.exe',
        browser_download_url: 'https://github.com/Asif616/Wavezz/releases/download/v1.0.3/Wavezz-Setup.exe',
        size: 12345
      }
    ]
  }
  t.mock.method(globalThis, 'fetch', async () => Response.json(release))
  const check = createUpdateChecker('1.0.2')
  assert.deepEqual(await check(true), {
    version: '1.0.3',
    notes: ['Resume where you left off', 'Cached Songs in Library'],
    publishedAt: '2026-12-11T00:00:00Z',
    asset: {
      name: 'Wavezz-Setup.exe',
      url: 'https://github.com/Asif616/Wavezz/releases/download/v1.0.3/Wavezz-Setup.exe',
      size: 12345
    }
  })
})

test('release notes prefer the What\'s new section and drop changelog boilerplate', () => {
  assert.deepEqual(
    parseReleaseNotes("## What's new\n- One\n- Two **bold**\n\n## Fixes\n- Three"),
    ['One', 'Two bold']
  )
  assert.deepEqual(parseReleaseNotes('- Alpha\n* Beta\n3. Gamma'), ['Alpha', 'Beta', 'Gamma'])
  assert.deepEqual(parseReleaseNotes('**Full Changelog**: https://github.com/Asif616/Wavezz/compare/v1.0.2...v1.0.3'), [])
  assert.deepEqual(parseReleaseNotes(''), [])
  assert.deepEqual(parseReleaseNotes(null), [])
  assert.deepEqual(parseReleaseNotes(42), [])
})

test('only the Wavezz installer asset for that exact release is accepted', () => {
  const good = 'https://github.com/Asif616/Wavezz/releases/download/v1.0.3/Wavezz-Setup.exe'
  assert.deepEqual(
    findUpdateAsset([{ name: 'Wavezz-Setup.exe', browser_download_url: good, size: 10 }], '1.0.3'),
    { name: 'Wavezz-Setup.exe', url: good, size: 10 }
  )
  const legacy = 'https://github.com/Asif616/Wavezz/releases/download/v1.0.3/Wavezz-Setup-1.0.3.exe'
  assert.equal(findUpdateAsset([{ name: 'Wavezz-Setup-1.0.3.exe', browser_download_url: legacy }], '1.0.3')?.url, legacy)
  // Wrong host, wrong version path, and the internal payload are all rejected.
  assert.equal(findUpdateAsset([{ name: 'Wavezz-Setup.exe', browser_download_url: 'https://example.com/Wavezz-Setup.exe' }], '1.0.3'), undefined)
  assert.equal(findUpdateAsset([{ name: 'Wavezz-Setup.exe', browser_download_url: 'https://github.com/Asif616/Wavezz/releases/download/v9.9.9/Wavezz-Setup.exe' }], '1.0.3'), undefined)
  assert.equal(findUpdateAsset([{ name: 'Wavezz-Setup-Payload-1.0.3.exe', browser_download_url: good }], '1.0.3'), undefined)
  assert.equal(findUpdateAsset('nope', '1.0.3'), undefined)
})

test('only Wavezz release URLs are generated', () => {
  assert.equal(releaseUrl('1.0.10'), 'https://github.com/Asif616/Wavezz/releases/tag/v1.0.10')
  assert.throws(() => releaseUrl('https://example.com/'))
  assert.throws(() => releaseUrl('1.0.10\n'))
})
