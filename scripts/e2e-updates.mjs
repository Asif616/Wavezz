import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { _electron as electron } from 'playwright-core'

const profile = await mkdtemp(join(tmpdir(), 'wavezz-updates-'))
let app

try {
  const executablePath = process.env.WAVEZZ_APP_EXE
  app = await electron.launch({
    executablePath, args: [...(executablePath ? [] : ['.']), `--user-data-dir=${profile}`], cwd: process.cwd()
  })
  assert.equal(resolve(await app.evaluate(({ app }) => app.getPath('userData'))), resolve(profile))
  const page = await app.firstWindow()
  const version = await app.evaluate(({ app }) => app.getVersion())
  const settings = page.getByRole('dialog', { name: 'Settings' })
  const updateDialog = page.getByRole('dialog', { name: /^Update (available|ready)$/ })

  await app.evaluate(() => {
    const fetchOriginal = globalThis.fetch
    globalThis.fetch = (url, ...args) => {
      const target = String(url)
      if (target.includes('/releases/download/')) {
        return Promise.resolve(new Response('fake-setup-bytes', {
          headers: { 'content-type': 'application/octet-stream', 'content-length': '16' }
        }))
      }
      if (target !== 'https://api.github.com/repos/Asif616/Wavezz/releases/latest') return fetchOriginal(url, ...args)
      if (globalThis.mockTag === 'offline') throw new Error('Network unavailable')
      const releaseVersion = String(globalThis.mockTag).replace(/^v/, '')
      return Promise.resolve(Response.json({
        tag_name: globalThis.mockTag,
        draft: false,
        prerelease: false,
        published_at: '2026-12-11T00:00:00Z',
        body: "## What's new\n- Resume playback where you left off\n- Cached songs in Library",
        assets: [{
          name: 'Wavezz-Setup.exe',
          browser_download_url: `https://github.com/Asif616/Wavezz/releases/download/v${releaseVersion}/Wavezz-Setup.exe`,
          size: 16
        }]
      }))
    }
  })

  async function mock(tag) {
    await app.evaluate((_, tag) => { globalThis.mockTag = tag }, tag)
  }

  async function check() {
    await settings.getByRole('button', { name: 'About', exact: true }).click()
    await settings.getByRole('button', { name: 'Check for updates' }).click()
    await settings.getByRole('button', { name: 'Check for updates' }).waitFor()
  }

  // Current version: no popup, Settings reports up to date.
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await mock(`v${version}`)
  await check()
  await settings.getByText('Wavezz is up to date.').waitFor()
  await settings.getByRole('button', { name: 'Close settings' }).click()
  await page.reload()
  assert.equal(await updateDialog.count(), 0, 'no update popup for the installed version')

  // Newer version: popup on launch with version and What's new notes.
  await mock('v999.0.10')
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await check()
  await settings.getByText('Wavezz 999.0.10 is available.').waitFor()
  await settings.getByRole('button', { name: 'Close settings' }).click()
  await page.reload()
  await updateDialog.getByText('Wavezz 999.0.10 is available.').waitFor()
  await updateDialog.getByText('Resume playback where you left off').waitFor()
  await updateDialog.getByText('Cached songs in Library').waitFor()

  // Dismissal is session-only: nothing is persisted, and relaunch reminds again.
  await updateDialog.getByRole('button', { name: 'Dismiss update' }).click()
  await updateDialog.waitFor({ state: 'detached' })
  assert.notEqual(await page.evaluate(() => window.wavezz.settings.get()).then((s) => s.dismissedUpdateVersion), '999.0.10')
  await page.reload()
  await updateDialog.getByText('Wavezz 999.0.10 is available.').waitFor()

  // Update now downloads in-app and lands on the restart prompt (no GitHub trip).
  await updateDialog.getByRole('button', { name: 'Update now' }).click()
  await page.getByRole('dialog', { name: 'Update ready' }).getByRole('button', { name: 'Restart now' }).waitFor()
  const downloaded = await page.evaluate(() => window.wavezz.app.downloadedUpdate())
  assert.equal(downloaded.version, '999.0.10')
  assert.equal(downloaded.bytes, 16)

  // Later on the ready prompt keeps the download; next launch goes straight to ready.
  await page.getByRole('dialog', { name: 'Update ready' }).getByRole('button', { name: 'Later', exact: true }).click()
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await check()
  await settings.getByText('Wavezz 999.0.10 is available.').waitFor()
  await settings.getByRole('button', { name: 'Close settings' }).click()
  await page.reload()
  await page.getByRole('dialog', { name: 'Update ready' }).getByRole('button', { name: 'Restart now' }).waitFor()

  // Offline manual check still reports gracefully.
  await page.getByRole('dialog', { name: 'Update ready' }).getByRole('button', { name: 'Dismiss update' }).click()
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await mock('offline')
  await check()
  await settings.getByText('Could not check GitHub.', { exact: false }).waitFor()
  console.log('PASS  Update popup with notes, session-only dismissal, in-app download, restart-ready relaunch, manual check, and offline feedback')
} finally {
  await app?.close().catch(() => {})
  await rm(profile, { recursive: true, force: true, maxRetries: 4 })
}
