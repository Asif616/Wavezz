import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright-core'

const profile = await mkdtemp(join(tmpdir(), 'wavezz-search-'))
const executablePath = process.env.WAVEZZ_APP_EXE
let app
try {
  const args = [...(executablePath ? [] : ['.']), `--user-data-dir=${profile}`]
  app = await electron.launch({ executablePath, args, cwd: process.cwd() })
  assert.equal(resolve(await app.evaluate(({ app }) => app.getPath('userData'))), resolve(profile))
  const page = await app.firstWindow()
  const errors = []
  page.on('pageerror', (err) => errors.push(err.message))

  await page.locator('aside').getByRole('button', { name: 'Search', exact: true }).click()
  await page.getByRole('textbox', { name: 'Search music' }).fill('Blinding Lights The Weeknd')
  await page.keyboard.press('Enter')
  const group = page.getByRole('group', { name: 'Search filters' })
  const region = (name) => page.getByRole('region', { name: `${name} results` })
  const filter = (name) => group.getByRole('button', { name: new RegExp(`^${name}(\\s|$)`) })
  assert.equal(await filter('All').getAttribute('aria-pressed'), 'true')
  assert.deepEqual(await group.locator('button').evaluateAll((buttons) => buttons.map((btn) => btn.dataset.searchFilter)),
    ['all', 'songs', 'videos', 'albums', 'artists'])
  assert.equal(await group.locator('button svg').count(), 5)

  const officialVideo = '4NRXx6U8ABQ'
  const combined = page.getByRole('region', { name: 'Top results', exact: true })
  await combined.locator(`[data-track-id="${officialVideo}"]`).waitFor({ timeout: 45000 })
  await combined.locator('[data-track-id="J7p4bzqLvCw"]').waitFor()
  const mixedIds = await combined.getByTestId('track-row').evaluateAll((rows) => rows.map((row) => row.dataset.trackId))
  assert(mixedIds.length > 8 && new Set(mixedIds).size === mixedIds.length)
  assert.equal(await region('Songs').count(), 0)
  assert.equal(await region('Videos').count(), 0)
  for (const name of ['Albums', 'Artists']) await region(name).waitFor({ state: 'attached' })
  if (process.env.WAVEZZ_SEARCH_SCREENSHOT) await page.screenshot({ path: process.env.WAVEZZ_SEARCH_SCREENSHOT })
  await filter('Videos').click()
  assert.equal(await filter('Videos').getAttribute('aria-pressed'), 'true')
  assert.equal(await region('Songs').count(), 0)
  assert(await region('Videos').getByTestId('track-row').count() > 4)

  for (const name of ['Songs', 'Albums', 'Artists', 'Videos']) {
    await filter(name).click()
    await region(name).waitFor()
    assert.equal(await page.getByRole('region', { name: /^(Songs|Videos|Albums|Artists) results$/ }).count(), 1)
  }
  await region('Videos').locator(`[data-track-id="${officialVideo}"]`).click()
  await page.waitForFunction(() => window.__wavezzAudio?.currentTime > 0.8 && !window.__wavezzAudio.paused, undefined, { timeout: 90000 })
  assert.equal(await page.locator('video').count(), 0)
  assert.match(await page.evaluate(() => window.__wavezzAudio.src), /^http:\/\/127\.0\.0\.1:\d+\/audio\//)

  await filter('All').click()
  await page.getByRole('textbox', { name: 'Search music' }).fill('Kathala Kannala')
  await page.keyboard.press('Enter')
  const trackId = 'eqy-DEKPxO8'
  const trackRow = combined.locator(`[data-track-id="${trackId}"]`)
  await trackRow.waitFor()
  const searchIds = await combined.getByTestId('track-row').evaluateAll((rows) => rows.map((row) => row.dataset.trackId))
  const related = await page.evaluate((id) => window.wavezz.related(id), trackId)
  assert(related.length > 1)
  await trackRow.click()
  await page.getByTestId('player-title').getByText('Kathala Kannala', { exact: true }).waitFor()
  await page.locator('footer').getByRole('button', { name: 'Queue', exact: true }).click()
  const drawer = page.getByRole('complementary', { name: 'Queue', exact: true })
  await drawer.locator(`[data-queue-row="${related[0].id}"]`).waitFor()
  const queueIds = await drawer.locator('[data-queue-row]').evaluateAll((rows) => rows.map((row) => row.dataset.queueRow))
  assert.deepEqual(queueIds, related.map(({ id }) => id))
  assert.notDeepEqual(queueIds, searchIds.slice(searchIds.indexOf(trackId) + 1))
  assert.deepEqual(errors, [])
  console.log('PASS  Search filters, audio-only music-video playback, and real related queue instead of search order')
} finally {
  await app?.close().catch(() => {})
  await rm(profile, { recursive: true, force: true, maxRetries: 4 })
}
