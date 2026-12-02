import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { _electron as electron } from 'playwright-core'

const root = process.cwd()
const errors = []

function log(step, detail = '') {
  console.log(`${step}${detail ? ` — ${detail}` : ''}`)
}

const app = await electron.launch({
  args: ['.'],
  cwd: root,
  env: { ...process.env, WAVEZZ_SMOKE: '1' }
})

const page = await app.firstWindow()
page.on('console', (msg) => {
  if (msg.type() === 'error') errors.push(`console: ${msg.text()}`)
})
page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`))

try {
  await page.waitForSelector('text=WAVEZZ', { timeout: 30000 })
  log('PASS  App launched')

  await page.keyboard.press('Control+k')
  await page.waitForSelector('[data-testid="search-input"]', { timeout: 15000 })
  log('PASS  Search view focused via Ctrl+K')

  await page.fill('[data-testid="search-input"]', 'Blinding Lights The Weeknd')
  await page.keyboard.press('Enter')

  const rows = page.locator('[data-testid="track-row"]')
  await rows.first().waitFor({ timeout: 30000 })
  const count = await rows.count()
  const firstTitle = (await rows.first().innerText()).split('\n').filter(Boolean).slice(0, 3).join(' / ')
  log('PASS  Live search results', `${count} rows · ${firstTitle}`)

  await rows.first().click()
  log('INFO  Clicked first result, waiting for audio…')

  await page.waitForFunction(
    () => {
      const a = window.__wavezzAudio
      return Boolean(a && a.currentTime > 1.2 && !a.paused && a.duration > 0)
    },
    null,
    { timeout: 60000, polling: 250 }
  )

  const state = await page.evaluate(() => {
    const a = window.__wavezzAudio
    return {
      currentTime: a.currentTime,
      duration: a.duration,
      paused: a.paused,
      src: a.src.replace(/\/audio\/[a-f0-9]+/, '/audio/<token>'),
      volume: a.volume
    }
  })
  log('PASS  Real audio playback', `${state.currentTime.toFixed(1)}s / ${state.duration.toFixed(1)}s · ${state.src}`)

  await page.click('[data-testid="play-toggle"]')
  await page.waitForFunction(() => window.__wavezzAudio?.paused === true, null, { timeout: 8000 })
  log('PASS  Pause')

  await page.click('[data-testid="play-toggle"]')
  await page.waitForFunction(() => window.__wavezzAudio?.paused === false, null, { timeout: 8000 })
  log('PASS  Resume')

  const beforeSeek = await page.evaluate(() => window.__wavezzAudio.currentTime)
  await page.keyboard.press('ArrowRight')
  await page.waitForTimeout(500)
  const afterSeek = await page.evaluate(() => window.__wavezzAudio.currentTime)
  if (afterSeek <= beforeSeek + 2) throw new Error(`Seek did not move playback (${beforeSeek} → ${afterSeek})`)
  log('PASS  Seek', `${beforeSeek.toFixed(1)}s → ${afterSeek.toFixed(1)}s`)

  const titleBefore = await page.textContent('[data-testid="player-title"]')
  await page.keyboard.press('Control+ArrowRight')
  await page.waitForFunction(
    (previous) => document.querySelector('[data-testid="player-title"]')?.textContent !== previous,
    titleBefore,
    { timeout: 45000 }
  )
  const titleAfter = await page.textContent('[data-testid="player-title"]')
  log('PASS  Next track', `${titleBefore} → ${titleAfter}`)

  await page.waitForFunction(
    () => {
      const a = window.__wavezzAudio
      return Boolean(a && a.currentTime > 0.5 && !a.paused)
    },
    null,
    { timeout: 45000, polling: 250 }
  )
  log('PASS  Auto-loaded next stream')

  await mkdir(join(root, 'docs'), { recursive: true })
  await page.screenshot({ path: join(root, 'docs', 'wavezz-player.png') })
  log('PASS  Screenshot saved', 'docs/wavezz-player.png')

  const relevant = errors.filter((e) => !/Autofill|DevTools|GPU|dbus|libva/i.test(e))
  if (relevant.length) {
    console.log('\nRenderer errors:')
    for (const error of relevant) console.log('  ' + error)
  }

  console.log('\nSMOKE TEST PASSED')
} catch (err) {
  console.error('\nSMOKE TEST FAILED:', err.message)
  try {
    await mkdir(join(root, 'docs'), { recursive: true })
    await page.screenshot({ path: join(root, 'docs', 'smoke-failure.png') })
    console.error('Failure screenshot: docs/smoke-failure.png')
  } catch {}
  process.exitCode = 1
} finally {
  await app.close().catch(() => {})
}
