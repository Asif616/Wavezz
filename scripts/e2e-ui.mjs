import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright-core'

const profile = await mkdtemp(join(tmpdir(), 'wavezz-ui-'))
let app
let page
const errors = []

const log = (name, detail = '') => console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`)

const waitForAudio = async (min = 0.8, timeout = 90000) => {
  await page.waitForFunction(
    (threshold) => {
      const a = window.__wavezzAudio
      return Boolean(a && a.currentTime > threshold && !a.paused)
    },
    min,
    { timeout, polling: 300 }
  )
}

try {
  const executablePath = process.env.WAVEZZ_APP_EXE
  app = await electron.launch({
    executablePath, args: [...(executablePath ? [] : ['.']), `--user-data-dir=${profile}`], cwd: process.cwd()
  })
  assert.equal(resolve(await app.evaluate(({ app }) => app.getPath('userData'))), resolve(profile))
  page = await app.firstWindow()
  page.on('pageerror', (e) => errors.push(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  await page.waitForSelector('text=WAVEZZ', { timeout: 45000 })
  await page.waitForTimeout(2500)
  if (await page.getByRole('button', { name: 'Expand sidebar' }).count()) {
    await page.getByRole('button', { name: 'Expand sidebar' }).click()
    await page.waitForTimeout(400)
  }
  log('Launch')

  // Album flow
  await page.keyboard.press('Control+k')
  await page.fill('[data-testid="search-input"]', 'Starboy The Weeknd')
  await page.keyboard.press('Enter')
  await page.waitForSelector('[data-testid="track-row"]', { timeout: 45000 })
  await page.getByRole('button', { name: /^Albums/ }).click()
  await page.waitForTimeout(900)
  const albumCard = page.locator('main button').filter({ hasText: 'Starboy' }).first()
  await albumCard.click()
  await page.locator('main h1').filter({ hasText: 'Starboy' }).waitFor({ timeout: 30000 })
  log('Album detail')

  await page.locator('main button').filter({ hasText: 'Play album' }).click()
  await waitForAudio(1)
  log('Album playback', (await page.evaluate(() => window.__wavezzAudio.duration.toFixed(0))) + 's stream')

  const queueText = await page.locator('main').innerText()
  if (!/\b\d+\s+songs?\b/.test(queueText)) throw new Error('Album header did not render song count')
  log('Album metadata')

  // Now playing overlay
  await page.locator('[data-testid="player-title"]').click()
  const closeNowPlaying = page.getByRole('button', { name: 'Close now playing' })
  await closeNowPlaying.waitFor({ timeout: 5000 })
  await page.keyboard.press('Escape')
  await closeNowPlaying.waitFor({ state: 'detached', timeout: 5000 })
  log('Now playing overlay')

  // Open the queue drawer over the album and remove a row.
  await page.locator('footer').getByRole('button', { name: 'Queue', exact: true }).click()
  const drawer = page.getByRole('complementary', { name: 'Queue' })
  await drawer.getByRole('heading', { name: 'Queue', exact: true }).waitFor({ timeout: 5000 })
  const countText = await drawer.locator('p').filter({ hasText: /tracks? ·/ }).first().innerText()
  const before = Number(countText.match(/(\d+)/)?.[1] ?? 0)
  if (before < 2) throw new Error(`Queue did not contain album tracks: "${countText}"`)
  log('Queue populated', countText)

  const nextUp = drawer.locator('[data-queue-row]')
  const beforeRows = await nextUp.count()
  await nextUp.first().getByRole('button', { name: 'Remove from queue' }).click({ force: true })
  await page.waitForTimeout(700)
  const afterRows = await nextUp.count()
  if (afterRows !== beforeRows - 1) throw new Error(`Remove from queue failed (${beforeRows} → ${afterRows})`)
  log('Remove from queue', `${beforeRows} → ${afterRows}`)
  await drawer.getByRole('button', { name: 'Close queue' }).click()

  // Add a different search result to the queue
  await page.keyboard.press('Control+k')
  await page.fill('[data-testid="search-input"]', 'Blinding Lights The Weeknd')
  await page.keyboard.press('Enter')
  await page.waitForSelector('[data-testid="track-row"]', { timeout: 45000 })
  await page.locator('[data-testid="track-row"]').nth(1).getByRole('button', { name: 'More options' }).click()
  await page.getByText('Add to queue', { exact: true }).click()
  await page.getByText('Added to queue').waitFor({ timeout: 5000 })
  log('Add to queue')

  // Artist flow
  await page.fill('[data-testid="search-input"]', 'The Weeknd')
  await page.keyboard.press('Enter')
  await page.waitForSelector('[data-testid="track-row"]', { timeout: 45000 })
  await page.getByRole('button', { name: /^Artists/ }).click()
  await page.waitForTimeout(900)
  await page.locator('main button').filter({ hasText: 'The Weeknd' }).first().click()
  await page.locator('main').getByText('Top songs', { exact: true }).waitFor({ timeout: 30000 })
  log('Artist detail')

  await page.locator('main button').filter({ hasText: 'Play top songs' }).click()
  await waitForAudio(1)
  log('Artist playback')

  // Transport controls
  const firstTitle = await page.textContent('[data-testid="player-title"]')
  await page.keyboard.press('Control+ArrowRight')
  await page.waitForFunction(
    (prev) => document.querySelector('[data-testid="player-title"]')?.textContent !== prev,
    firstTitle,
    { timeout: 60000 }
  )
  await waitForAudio(0.5)
  log('Next track')

  const prevTitleBefore = await page.textContent('[data-testid="player-title"]')
  await page.keyboard.press('Control+ArrowLeft')
  await page.waitForFunction(
    (first) => document.querySelector('[data-testid="player-title"]')?.textContent === first,
    firstTitle,
    { timeout: 60000 }
  )
  await waitForAudio(0.5)
  log('Previous track', `${prevTitleBefore} → ${firstTitle}`)

  // Volume + mute
  const volumeBefore = await page.evaluate(() => window.__wavezzAudio.volume)
  await page.keyboard.press('KeyM')
  await page.waitForFunction(() => window.__wavezzAudio.muted === true, null, { timeout: 5000 })
  await page.keyboard.press('KeyM')
  await page.waitForFunction(() => window.__wavezzAudio.muted === false, null, { timeout: 5000 })
  log('Mute toggle', `volume ${volumeBefore}`)

  // Sidebar collapse persists in the UI
  const aside = page.locator('aside').filter({ has: page.getByRole('button', { name: 'Home', exact: true }) })
  const wide = await aside.evaluate((el) => el.getBoundingClientRect().width)
  await page.getByRole('button', { name: 'Collapse sidebar' }).click()
  await page.waitForTimeout(500)
  const narrow = await aside.evaluate((el) => el.getBoundingClientRect().width)
  if (!(narrow < wide - 80)) throw new Error(`Sidebar did not collapse (${wide} → ${narrow})`)
  log('Sidebar collapse', `${wide}px → ${narrow}px`)
  await page.getByRole('button', { name: 'Expand sidebar' }).click()
  await page.waitForTimeout(500)

  // Settings + engine
  await page.locator('aside button').filter({ hasText: 'Settings' }).click()
  await page.getByRole('dialog', { name: 'Settings' }).waitFor({ timeout: 5000 })
  await page.getByRole('button', { name: 'Listening History' }).click()
  await page.getByRole('heading', { name: 'Listening history' }).waitFor({ timeout: 10000 })
  await page.keyboard.press('Escape')
  log('Settings dialog')

  const relevant = errors.filter((e) => !/Autofill|DevTools|GPU|libva|dbus|Parser|InnertubeError/i.test(e))
  if (relevant.length) {
    console.log('Renderer errors:')
    for (const error of relevant) console.log('  ' + error)
  }

  console.log('\nUI E2E PASSED')
} catch (err) {
  console.error('\nUI E2E FAILED:', err.message)
  const screenshot = process.env.WAVEZZ_FAILURE_SCREENSHOT
  if (screenshot) await page?.screenshot({ path: screenshot }).catch(() => {})
  process.exitCode = 1
} finally {
  await app?.close().catch(() => {})
  await rm(profile, { recursive: true, force: true, maxRetries: 4 })
}
