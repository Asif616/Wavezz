import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright-core'

const profile = await mkdtemp(join(tmpdir(), 'wavezz-resume-'))
const executablePath = process.env.WAVEZZ_APP_EXE
let app

async function launch() {
  const args = [...(executablePath ? [] : ['.']), `--user-data-dir=${profile}`]
  app = await electron.launch({ executablePath, args, cwd: process.cwd() })
  assert.equal(resolve(await app.evaluate(({ app }) => app.getPath('userData'))), resolve(profile))
  const page = await app.firstWindow()
  await page.getByRole('button', { name: /^(Collapse|Expand) sidebar$/ }).waitFor()
  return page
}

try {
  let page = await launch()
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  await page.getByTestId('search-input').fill('Blinding Lights The Weeknd')
  await page.keyboard.press('Enter')
  await page.locator('[data-track-id="J7p4bzqLvCw"]').click({ timeout: 45000 })
  await page.waitForFunction(() => window.__wavezzAudio?.currentTime > 0.8 && !window.__wavezzAudio.paused)

  // Jump to a known position, pause, and confirm the session was persisted.
  await page.evaluate(() => {
    window.__wavezzAudio.currentTime = 30
  })
  await page.waitForFunction(() => window.__wavezzAudio.currentTime > 30)
  await page.locator('footer').getByRole('button', { name: 'Pause', exact: true }).click()
  await page.waitForFunction(() => window.__wavezzAudio.paused)
  await page.waitForFunction(async () => {
    const session = await window.wavezz.session.get()
    return session?.currentId === 'J7p4bzqLvCw' && session.progress > 29
  })
  const beforeTitle = await page.getByTestId('player-title').innerText()
  await app.close()
  app = undefined

  // Relaunch: same song restored paused at (approximately) the same timestamp.
  page = await launch()
  await page.getByTestId('player-title').waitFor({ timeout: 45000 })
  assert.match(await page.getByTestId('player-title').innerText(), /Blinding Lights/)
  assert.equal((await page.getByTestId('player-title').innerText()).trim(), beforeTitle.trim())
  await page.waitForFunction(
    () => window.__wavezzAudio?.currentTime > 25 && window.__wavezzAudio?.paused,
    undefined,
    { timeout: 90000 }
  )
  const time = await page.evaluate(() => window.__wavezzAudio.currentTime)
  assert(time > 25 && time < 45, `expected resume near 30s, got ${time}`)

  // Pressing play continues from the restored position, not from zero.
  await page.locator('footer').getByRole('button', { name: 'Play', exact: true }).click()
  await page.waitForFunction((from) => !window.__wavezzAudio.paused && window.__wavezzAudio.currentTime > from, time)
  console.log('PASS  Resume restores song and position paused after restart, then continues from there')
} finally {
  await app?.close().catch(() => {})
  await rm(profile, { recursive: true, force: true, maxRetries: 4 })
}
