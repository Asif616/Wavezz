import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright-core'

const profile = await mkdtemp(join(tmpdir(), 'wavezz-screenshots-'))
const output = resolve(process.env.WAVEZZ_SCREENSHOT_DIR ?? 'docs')
const executablePath = process.env.WAVEZZ_APP_EXE
const playlistName = 'Late Night Rotation'
const query = 'Blinding Lights The Weeknd'
const seedId = 'J7p4bzqLvCw'
let app

try {
  await mkdir(output, { recursive: true })
  const args = [...(executablePath ? [] : ['.']), `--user-data-dir=${profile}`]
  app = await electron.launch({ executablePath, args, cwd: process.cwd() })
  assert.equal(resolve(await app.evaluate(({ app }) => app.getPath('userData'))), resolve(profile))
  const page = await app.firstWindow()
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].setSize(1360, 860))
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.locator('aside').getByRole('button', { name: 'Home', exact: true }).waitFor()

  await page.evaluate(async ({ name, query, seedId }) => {
    const [first, second, third, fourth] = await Promise.all([
      window.wavezz.search(query),
      window.wavezz.search('Kathala Kannala Anjathe'),
      window.wavezz.search('Get Lucky Daft Punk'),
      window.wavezz.search('Aasa Kooda Sai Abhyankkar')
    ])
    const mix = [
      first.songs.find((song) => song.id === seedId),
      second.songs.find((song) => song.id === 'eqy-DEKPxO8') ?? second.songs[0],
      third.songs[0],
      first.songs.find((song) => song.artists.some((artist) => artist === 'The Streets')) ?? second.songs[1]
    ].filter(Boolean)
    if (new Set(mix.map((song) => song.id)).size !== 4) throw new Error('Could not load four unique sample tracks.')
    const playlist = await window.wavezz.playlists.create(name, mix[0])
    for (const track of mix.slice(1)) await window.wavezz.playlists.add(playlist.id, track)
    for (const track of [mix[2], mix[1]]) await window.wavezz.likes.set(track, true)
    // Seed history so Jump back in shows its full five-card row in the shot.
    const fifth = fourth.songs.find((song) => !mix.some((track) => track.id === song.id)) ?? fourth.songs[0]
    const recentSeed = fifth && !mix.some((track) => track.id === fifth.id) ? [...mix, fifth] : mix
    localStorage.setItem('wavezz:recent', JSON.stringify(recentSeed))
  }, { name: playlistName, query, seedId })
  await page.reload()
  const nav = page.locator('aside').first()

  async function shot(name) {
    await page.evaluate(async () => {
      await document.fonts.ready
      await Promise.allSettled([...document.images].filter((img) => {
        const rect = img.getBoundingClientRect()
        return rect.width && rect.height && rect.top < innerHeight && rect.bottom > 0 && rect.left < innerWidth && rect.right > 0
      }).map((img) => img.decode()))
      if (/\byoutube music\b|yt-dlp/i.test(document.body.innerText)) throw new Error('Unexpected branding in the screenshot.')
    })
    await page.screenshot({ path: join(output, `${name}.png`), scale: 'css', animations: 'disabled' })
    console.log(`Captured ${name}.png`)
  }

  async function checkControls(scope) {
    const controls = scope.getByRole('group', { name: 'Playback controls' })
    const buttons = await controls.getByRole('button').evaluateAll((elements) => elements.map((element) => {
      const { top, height } = element.getBoundingClientRect()
      return { name: element.getAttribute('aria-label'), center: top + height / 2 }
    }))
    assert.equal(buttons.length, 7)
    assert.deepEqual(buttons.slice(0, 2).map(({ name }) => name), ['Shuffle', 'Like song'])
    assert.equal(buttons[5].name, 'Add to playlist')
    assert.match(buttons[6].name, /^Repeat /)
    assert(buttons.every(({ center }) => Math.abs(center - buttons[3].center) < 1))
  }

  await nav.getByRole('button', { name: 'Search', exact: true }).click()
  await page.getByRole('textbox', { name: 'Search music' }).fill(query)
  await page.keyboard.press('Enter')
  const hit = page.getByRole('region', { name: 'Top results' }).locator(`[data-track-id="${seedId}"]`)
  await hit.click({ timeout: 45000 })
  await page.waitForFunction(() => window.__wavezzAudio?.currentTime > 0.8 && !window.__wavezzAudio.paused, undefined, { timeout: 90000 })
  const footer = page.locator('footer')
  await checkControls(footer)
  const heart = footer.getByRole('button', { name: 'Like song' })
  if (await heart.getAttribute('aria-pressed') !== 'true') await heart.click()
  await footer.getByRole('button', { name: 'Like song', pressed: true }).waitFor()
  await shot('search')

  // Settings sub-nav (defaults to the Mini Player Widget section).
  await page.locator('aside button').filter({ hasText: 'Settings' }).click()
  await page.getByRole('dialog', { name: 'Settings' }).waitFor()
  await page.getByRole('switch', { name: 'Floating mini widget' }).waitFor()
  await shot('settings')
  await page.keyboard.press('Escape')
  await page.getByRole('dialog', { name: 'Settings' }).waitFor({ state: 'detached' })

  // Floating mini widget, expanded from the collapsed disc.
  await page.evaluate(async () => {
    await window.wavezz.settings.set({ miniWidgetEnabled: true })
  })
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].minimize())
  let mini = null
  for (let attempt = 0; attempt < 60 && !mini; attempt++) {
    mini = app.windows().find((candidate) => candidate.url().includes('widget.html')) ?? null
    if (!mini) await page.waitForTimeout(250)
  }
  assert(mini, 'Mini widget window did not appear after minimize.')
  await mini.waitForSelector('[data-testid="mini-expand"]', { timeout: 15000 })
  await mini.click('[data-testid="mini-expand"]')
  await mini.waitForSelector('[data-testid="mini-expanded"]', { timeout: 15000 })
  await mini.waitForTimeout(600)
  await mini.screenshot({ path: join(output, 'mini-widget.png'), scale: 'css', animations: 'disabled' })
  console.log('Captured mini-widget.png')
  await mini.click('[data-testid="mini-open-full"]')
  await page.waitForTimeout(600)

  const queueButton = footer.getByRole('button', { name: 'Queue', exact: true })
  const drawer = page.getByRole('complementary', { name: 'Queue' })
  await queueButton.click()
  await drawer.locator('[data-queue-row]').nth(2).waitFor()
  assert.equal(await drawer.locator('[data-queue-row]').getByRole('button', { name: /^(Add to playlist|Like song)$/ }).count(), 0)
  await shot('queue')
  await drawer.getByRole('button', { name: 'Close queue' }).click()

  await page.getByTestId('player-title').click()
  await checkControls(page.getByRole('region', { name: 'Now playing details' }))
  await page.getByRole('button', { name: 'Lyrics', exact: true }).click()
  await page.getByText('Synced lyrics', { exact: true }).waitFor()
  const cue = page.getByLabel('Timed lyric lines').getByRole('button').nth(6)
  await cue.evaluate((button) => button.click())
  await page.waitForFunction(() => {
    const line = document.querySelector('[aria-current="true"]')?.getBoundingClientRect()
    const pane = document.querySelector('[aria-label="Timed lyric lines"]')?.getBoundingClientRect()
    return line && pane && line.top >= pane.top + 50 && line.bottom <= pane.bottom - 30
  })
  await shot('now-playing')
  await page.getByRole('button', { name: 'Close now playing' }).click()

  await nav.getByRole('button', { name: 'Home', exact: true }).click()
  await page.locator('main .shelf-scroll img').first().waitFor({ timeout: 45000 })
  await page.getByRole('heading', { name: 'Jump back in' }).waitFor()
  await shot('home')

  await nav.getByRole('button', { name: playlistName, exact: true }).click()
  await page.getByRole('heading', { name: playlistName, exact: true }).waitFor()
  assert.equal(await page.getByTestId('track-row').count(), 4)
  await shot('playlists')

  await nav.getByRole('button', { name: 'Library', exact: true }).click()
  await page.getByRole('heading', { name: 'Library', exact: true }).first().waitFor()
  await shot('library')

  await nav.getByRole('button', { name: 'Liked Songs', exact: true }).click()
  await page.getByRole('heading', { name: 'Liked Songs', exact: true }).waitFor()
  assert.equal(await page.getByTestId('track-row').count(), 3)
  await shot('liked-songs')
  assert.deepEqual(errors, [])
} finally {
  await app?.close().catch(() => {})
  await rm(profile, { recursive: true, force: true, maxRetries: 4 })
}
