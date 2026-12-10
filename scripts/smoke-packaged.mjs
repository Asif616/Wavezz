import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { _electron as electron } from 'playwright-core'

const root = process.cwd()
const { version } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
const exe =
  process.env.WAVEZZ_APP_EXE ??
  join(root, 'release', `v${version}`, 'win-unpacked', 'Wavezz.exe')

if (!existsSync(exe)) {
  console.error(`Packaged app not found at ${exe}. Run "npm run dist:dir" first.`)
  process.exit(1)
}

const app = await electron.launch({ executablePath: exe, args: [] })
const page = await app.firstWindow()
const errors = []
page.on('pageerror', (e) => errors.push(e.message))
page.on('console', (m) => {
  if (m.type() === 'error') errors.push(m.text())
})

try {
  await page.waitForSelector('text=WAVEZZ', { timeout: 45000 })
  console.log('PASS  Packaged app launched')

  await page.waitForTimeout(3500)
  const shells = await page.locator('main section').count()
  if (shells < 1) throw new Error('Home feed rendered no shelves')
  console.log('PASS  Packaged home feed', `${shells} shelves`)

  await page.keyboard.press('Control+k')
  await page.fill('[data-testid="search-input"]', 'Blinding Lights The Weeknd')
  await page.keyboard.press('Enter')
  await page.waitForSelector('[data-testid="track-row"]', { timeout: 45000 })
  console.log('PASS  Packaged live search')

  await page.locator('[data-testid="track-row"]').first().click()
  await page.waitForFunction(
    () => {
      const a = window.__wavezzAudio
      return Boolean(a && a.currentTime > 1 && !a.paused)
    },
    null,
    { timeout: 90000, polling: 300 }
  )
  const state = await page.evaluate(() => ({
    time: window.__wavezzAudio.currentTime,
    duration: window.__wavezzAudio.duration,
    src: window.__wavezzAudio.src.replace(/\/audio\/[a-f0-9]+/, '/audio/<token>')
  }))
  console.log('PASS  Packaged audio playback', `${state.time.toFixed(1)}s / ${state.duration.toFixed(1)}s`, state.src)

  const engine = await page.evaluate(() => window.wavezz.engine.info())
  console.log('PASS  Packaged engine', `${engine.version} · ${engine.source} · ${engine.path}`)
  if (!engine.path.includes('AppData')) throw new Error('Packaged app did not use the writable engine copy')

  await page.keyboard.press('KeyM')
  await page.waitForFunction(() => window.__wavezzAudio.muted === true, null, { timeout: 5000 })
  await page.keyboard.press('KeyM')
  await page.waitForFunction(() => window.__wavezzAudio.muted === false, null, { timeout: 5000 })
  console.log('PASS  Packaged mute toggle')

  await page.keyboard.press('KeyR')
  await page.getByTitle('Repeat all').waitFor({ timeout: 5000 })
  await page.keyboard.press('KeyR')
  await page.getByTitle('Repeat one').waitFor({ timeout: 5000 })
  await page.keyboard.press('KeyR')
  await page.getByTitle('Repeat off').waitFor({ timeout: 5000 })
  console.log('PASS  Packaged repeat cycle')

  await page.keyboard.press('KeyS')
  await page.getByTitle('Shuffle on').waitFor({ timeout: 5000 })
  await page.keyboard.press('KeyS')
  await page.getByTitle('Shuffle off').waitFor({ timeout: 5000 })
  console.log('PASS  Packaged shuffle toggle')

  await page.locator('aside button').filter({ hasText: 'Settings' }).click()
  await page.getByRole('dialog', { name: 'Settings' }).waitFor({ timeout: 5000 })
  await page.getByRole('button', { name: 'Listening History' }).click()
  await page.getByRole('heading', { name: 'Listening history' }).waitFor({ timeout: 10000 })
  await page.keyboard.press('Escape')
  console.log('PASS  Packaged settings dialog')

  const relevant = errors.filter((e) => !/Autofill|DevTools|GPU|libva|dbus/i.test(e))
  if (relevant.length) {
    console.log('Renderer errors:')
    for (const error of relevant) console.log('  ' + error)
  }

  console.log('\nPACKAGED SMOKE PASSED')
} catch (err) {
  console.error('\nPACKAGED SMOKE FAILED:', err.message)
  process.exitCode = 1
} finally {
  await app.close().catch(() => {})
}
