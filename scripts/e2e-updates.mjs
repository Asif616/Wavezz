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

  await app.evaluate(() => {
    const fetchOriginal = globalThis.fetch
    globalThis.fetch = (url, ...args) => {
      if (url !== 'https://api.github.com/repos/Asif616/Wavezz/releases/latest') return fetchOriginal(url, ...args)
      if (globalThis.mockTag === 'offline') throw new Error('Network unavailable')
      return Promise.resolve(Response.json({ tag_name: globalThis.mockTag, draft: false, prerelease: false }))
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

  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await mock(`v${version}`)
  await check()
  await settings.getByText('Wavezz is up to date.').waitFor()
  await mock('v999.0.10')
  await check()
  await settings.getByText('Wavezz 999.0.10 is available.').waitFor()
  await page.reload()
  const notice = page.getByRole('complementary', { name: 'Wavezz update' })
  await notice.getByText('Wavezz 999.0.10 is available.').waitFor()
  await notice.getByRole('button', { name: 'Dismiss update' }).click()
  await page.waitForFunction(async () => (await window.wavezz.settings.get()).dismissedUpdateVersion === '999.0.10')
  await page.reload()
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await check()
  await settings.getByText('Wavezz 999.0.10 is available.').waitFor()
  assert.equal(await notice.count(), 0)
  await mock('v999.0.11')
  await check()
  await settings.getByText('Wavezz 999.0.11 is available.').waitFor()
  await page.reload()
  await notice.getByText('Wavezz 999.0.11 is available.').waitFor()
  await page.getByRole('button', { name: 'Settings', exact: true }).click()
  await mock('offline')
  await check()
  await settings.getByText('Could not check GitHub.', { exact: false }).waitFor()
  console.log('PASS  Update notice, dismissal persistence, later releases, manual check, and offline feedback')
} finally {
  await app?.close().catch(() => {})
  await rm(profile, { recursive: true, force: true, maxRetries: 4 })
}
