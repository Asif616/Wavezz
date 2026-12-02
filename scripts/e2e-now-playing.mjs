import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright-core'

const profile = await mkdtemp(join(tmpdir(), 'wavezz-now-playing-'))
const executablePath = process.env.WAVEZZ_APP_EXE
let app
try {
  const args = [...(executablePath ? [] : ['.']), `--user-data-dir=${profile}`]
  app = await electron.launch({ executablePath, args, cwd: process.cwd() })
  assert.equal(resolve(await app.evaluate(({ app }) => app.getPath('userData'))), resolve(profile))
  const page = await app.firstWindow()
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1360, 860))
  const errors = []
  page.on('pageerror', (err) => errors.push(err.message))

  // The timed source rejects metadata for a different recording and falls back.
  const lyrics = await page.evaluate(async () => {
    const match = { title: 'Blinding Lights', artists: ['The Weeknd'], album: 'Blinding Lights', duration: 202 }
    return {
      timed: await window.wavezz.lyrics('J7p4bzqLvCw', match),
      fallback: await window.wavezz.lyrics('4NRXx6U8ABQ', { ...match, duration: 264 })
    }
  })
  assert(lyrics.timed?.lines?.length > 12, 'Expected timed lyrics for the single')
  assert(lyrics.fallback?.text && !lyrics.fallback.lines, 'Expected plain lyrics for the longer music video')
  const kathala = await page.evaluate(() => window.wavezz.lyrics('eqy-DEKPxO8', {
    title: 'Kathala Kannala',
    artists: ['Sundar C. Babu', 'Kabilan', 'Naveen Madhav'],
    album: 'Anjathe (Original Motion Picture Soundtrack)',
    duration: 274
  }))
  assert(kathala?.lines?.length > 2, 'Expected synced lyrics despite punctuation differences in the artist credit')
  const thendral = await page.evaluate(() => window.wavezz.lyrics('IJgBsrBmoYs', {
    title: 'Thendral Vanthu Theendumbothu',
    artists: ['Ilaiyaraaja', 'Vaali', 'S. Janaki', 'Ganesh Manivannan'],
    album: 'Avatharam (Original Motion Picture Soundtrack)',
    duration: 318
  }))
  assert(thendral?.text && !thendral.lines && thendral.credit === 'Lyrics from LRCLIB',
    'Expected matched plain lyrics when the soundtrack recording has no timestamps')

  await page.locator('aside').getByRole('button', { name: 'Search', exact: true }).click()
  await page.getByTestId('search-input').fill('Blinding Lights The Weeknd')
  await page.keyboard.press('Enter')
  // Wait for a real result, using the single rather than the differently cut music video.
  await page.locator('[data-track-id="J7p4bzqLvCw"]').click({ timeout: 45000 })
  await page.waitForFunction(() => window.__wavezzAudio?.currentTime > 0.8 && !window.__wavezzAudio.paused)
  await page.getByTestId('player-title').click()
  const record = page.locator('.wz-record-rotor')
  await page.waitForFunction(() => document.querySelector('.wz-record-rotor')?.dataset.spinning === 'true')
  assert.equal(await record.evaluate((el) => getComputedStyle(el).animationPlayState), 'running')
  await page.locator('.wz-now-playing').getByRole('button', { name: 'Pause', exact: true }).click()
  await page.waitForFunction(() => document.querySelector('.wz-record-rotor')?.dataset.spinning === 'false')
  assert.equal(await record.evaluate((el) => getComputedStyle(el).animationPlayState), 'paused')

  await page.getByRole('button', { name: 'Lyrics', exact: true }).click()
  await page.getByText('Synced lyrics', { exact: true }).waitFor()
  assert(await record.isVisible())
  const viewport = page.getByLabel('Timed lyric lines')
  const cue = viewport.getByRole('button').nth(12)
  const cueText = await cue.innerText()
  await cue.evaluate((el) => el.click())
  await page.waitForFunction((text) => document.querySelector('[aria-current="true"]')?.textContent.trim() === text, cueText)
  await page.waitForFunction(() => document.querySelector('[aria-label="Timed lyric lines"]')?.scrollTop > 60)
  await viewport.hover()
  const beforeScroll = await viewport.evaluate((el) => el.scrollTop)
  await page.mouse.wheel(0, -280)
  await page.waitForFunction((before) => document.querySelector('[aria-label="Timed lyric lines"]')?.scrollTop < before - 20, beforeScroll)
  await page.getByRole('button', { name: 'Follow lyrics' }).click()
  await page.getByRole('button', { name: 'Follow lyrics' }).waitFor({ state: 'detached' })
  await page.waitForFunction(() => {
    const view = document.querySelector('[aria-label="Timed lyric lines"]')?.getBoundingClientRect()
    const line = document.querySelector('[aria-current="true"]')?.getBoundingClientRect()
    return view && line && line.top > view.top + 20 && line.bottom < view.bottom - 20
  })

  if (process.env.WAVEZZ_NOW_PLAYING_SCREENSHOT) {
    await page.screenshot({ path: process.env.WAVEZZ_NOW_PLAYING_SCREENSHOT })
  }
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1000, 660))
  await record.waitFor({ state: 'hidden' })
  assert(await viewport.isVisible())
  await page.getByRole('button', { name: 'Now playing', exact: true }).click()
  await record.waitFor()
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.locator('.wz-now-playing').getByRole('button', { name: 'Play', exact: true }).click()
  await page.waitForFunction(() => document.querySelector('.wz-record-rotor')?.dataset.spinning === 'true')
  assert.equal(await record.evaluate((el) => getComputedStyle(el).animationName), 'none')
  assert.equal(await page.locator('.wz-now-playing').getByRole('button', { name: /queue/i }).count(), 0)
  const queueToggle = page.locator('footer').getByRole('button', { name: 'Queue', exact: true })
  const queueDrawer = page.getByRole('complementary', { name: 'Queue' })
  await queueToggle.click()
  await page.getByRole('heading', { name: 'Next up' }).waitFor()
  assert(await record.isVisible(), 'Opening the queue keeps the Now Playing view open')
  await page.keyboard.press('Escape')
  await queueDrawer.waitFor({ state: 'detached' })
  assert(await record.isVisible(), 'Escape closes only the queue first')

  const related = await page.evaluate(() => window.wavezz.related('J7p4bzqLvCw'))
  assert(related.length > 1 && related.every((track) => track.id !== 'J7p4bzqLvCw'))
  assert.equal(new Set(related.map((track) => track.id)).size, related.length)
  await page.locator('aside').getByRole('button', { name: 'Home', exact: true }).click()
  await page.locator('main section').filter({ has: page.getByRole('heading', { name: 'Jump back in' }) })
    .getByRole('button', { name: /Blinding Lights The Weeknd/i }).click()
  await page.keyboard.press('q')
  await page.locator(`[data-queue-row="${related[0].id}"]`).waitFor()
  const order = await page.locator('[data-queue-row]').evaluateAll((rows) => rows.map((row) => row.dataset.queueRow))
  assert.deepEqual(order, related.map((track) => track.id))

  const keepPlaying = page.getByRole('button', { name: 'Keep playing', exact: true })
  assert.equal(await keepPlaying.getAttribute('aria-pressed'), 'false')
  await page.getByRole('button', { name: 'Clear', exact: true }).click()
  await keepPlaying.click()
  await page.waitForFunction(async () => (await window.wavezz.settings.get()).keepPlaying)
  await page.reload()
  await queueToggle.click()
  assert.equal(await keepPlaying.getAttribute('aria-pressed'), 'true')
  await queueToggle.click()

  await page.locator('aside').getByRole('button', { name: 'Search', exact: true }).click()
  await page.getByTestId('search-input').fill('Blinding Lights The Weeknd')
  await page.keyboard.press('Enter')
  await page.locator('[data-track-id="J7p4bzqLvCw"]').getByRole('button', { name: 'More options' }).click()
  await page.getByRole('button', { name: 'Play now', exact: true }).click()
  await queueToggle.click()
  await page.locator(`[data-queue-row="${related[0].id}"]`).waitFor()
  await page.waitForFunction(() => window.__wavezzAudio?.currentTime > 0.8 && !window.__wavezzAudio.paused)
  await page.evaluate(() => {
    const audio = window.__wavezzAudio
    audio.currentTime = audio.duration - 0.3
  })
  await page.getByTestId('player-title').getByText(related[0].title, { exact: true }).waitFor()
  assert.equal(await keepPlaying.getAttribute('aria-pressed'), 'true')
  assert.deepEqual(errors, [])
  console.log('PASS  Live synced lyrics, record, related songs from history, and persisted Keep playing with real auto-advance')
} finally {
  await app?.close().catch(() => {})
  await rm(profile, { recursive: true, force: true, maxRetries: 4 })
}
