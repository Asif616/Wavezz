// E2E check for the floating mini widget, without a production build.
// Starts a Vite dev server for the renderer, launches Electron against it
// (ELECTRON_RENDERER_URL), then drives the main window + widget window.
// Requires out/main/index.js from a prior `npm run dev` or `npm run build`.
import { existsSync, readFileSync } from 'node:fs'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { createServer } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { _electron as electron } from 'playwright-core'

const root = process.cwd()
const shots = join(tmpdir(), 'wavezz-mini-e2e')
await mkdir(shots, { recursive: true })

if (!existsSync(join(root, 'out/main/index.js'))) {
  console.error('out/main/index.js missing — run `npm run dev` once (or `npm run build`) first.')
  process.exit(1)
}

const errors = []
function log(step, detail = '') {
  console.log(`${step}${detail ? ` — ${detail}` : ''}`)
}
function assert(cond, message) {
  if (!cond) throw new Error(message)
}

const vite = await createServer({
  configFile: false,
  root: resolve(root, 'src/renderer'),
  logLevel: 'warn',
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      '@renderer': resolve(root, 'src/renderer/src'),
      '@shared': resolve(root, 'src/shared')
    }
  },
  server: { host: '127.0.0.1', port: 5174, strictPort: true }
})
await vite.listen()

const profile = await mkdtemp(join(tmpdir(), 'wavezz-mini-profile-'))
let app = null
try {
  app = await electron.launch({
    args: ['.', `--user-data-dir=${profile}`],
    cwd: root,
    env: { ...process.env, ELECTRON_RENDERER_URL: 'http://127.0.0.1:5174' }
  })
  const userData = await app.evaluate(({ app }) => app.getPath('userData'))
  assert(resolve(userData) === resolve(profile), 'Wavezz did not use the temporary test profile')

  const attach = (page, label) => {
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`${label} console: ${msg.text()}`)
    })
    page.on('pageerror', (err) => errors.push(`${label} pageerror: ${err.message}`))
  }

  app.on('window', (page) => attach(page, 'window'))
  const page = await app.firstWindow()
  attach(page, 'main')
  const windowsState = () =>
    app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows().map((w) => ({
        title: w.getTitle(),
        visible: w.isVisible(),
        minimized: w.isMinimized(),
        focused: w.isFocused(),
        alwaysOnTop: w.isAlwaysOnTop(),
        url: w.webContents.getURL()
      }))
    )
  const widgetPage = async () => {
    const all = app.windows()
    return all.find((p) => p.url().includes('widget.html')) ?? null
  }
  const waitWidgetVisible = async () => {
    await page.waitForFunction(() => true, null, { timeout: 1000 }).catch(() => {})
    for (let i = 0; i < 60; i++) {
      const states = await windowsState()
      const mini = states.find((s) => s.url.includes('widget.html'))
      if (mini?.visible) return true
      await page.waitForTimeout(250)
    }
    return false
  }
  const widgetBounds = () =>
    app.evaluate(({ BrowserWindow }) => {
      const win = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('widget.html'))
      return win ? win.getBounds() : null
    })
  const waitWidgetHidden = async () => {
    for (let i = 0; i < 40; i++) {
      const states = await windowsState()
      const mini = states.find((s) => s.url.includes('widget.html'))
      if (!mini || !mini.visible) return true
      await page.waitForTimeout(250)
    }
    return false
  }

  await page.waitForSelector('text=WAVEZZ', { timeout: 30000 })
  log('PASS  App launched (dev renderer)')

  // --- Settings sub-nav -----------------------------------------------------
  await page.getByRole('button', { name: 'Settings' }).click()
  await page.waitForSelector('[aria-label="Settings sections"]', { timeout: 10000 })
  for (const label of ['Mini Player Widget', 'Listening History', 'Keyboard Shortcuts', 'About']) {
    assert(await page.getByRole('button', { name: label }).isVisible(), `Missing settings tab ${label}`)
  }
  log('PASS  Settings sub-nav tabs all present with labels')

  const toggle = page.getByRole('switch', { name: 'Floating mini widget' })
  await toggle.waitFor({ timeout: 10000 })
  assert((await toggle.getAttribute('aria-checked')) === 'false', 'Widget toggle should start off')
  log('PASS  Widget section is the default tab, toggle off')

  await page.getByRole('button', { name: 'Listening History' }).click()
  await page.waitForSelector('text=Clears this device', { timeout: 5000 })
  await page.getByRole('button', { name: 'Keyboard Shortcuts' }).click()
  await page.waitForSelector('kbd', { timeout: 5000 })
  await page.getByRole('button', { name: 'About' }).click()
  await page.waitForSelector('text=Chromium', { timeout: 5000 })
  log('PASS  History / Shortcuts / About sections render in sub-nav')

  await page.getByRole('button', { name: 'Mini Player Widget' }).click()
  await toggle.click()
  await page.waitForFunction(
    async () => (await window.wavezz.settings.get()).miniWidgetEnabled === true,
    null,
    { timeout: 10000 }
  )
  log('PASS  Widget toggle persists miniWidgetEnabled=true')

  await page.keyboard.press('Escape')
  await page.waitForTimeout(300)

  // --- Start real playback --------------------------------------------------
  await page.keyboard.press('Control+k')
  await page.waitForSelector('[data-testid="search-input"]', { timeout: 15000 })
  await page.fill('[data-testid="search-input"]', 'Blinding Lights The Weeknd')
  await page.keyboard.press('Enter')
  const rows = page.locator('[data-testid="track-row"]')
  await rows.first().waitFor({ timeout: 45000 })
  await rows.first().click()
  await page.waitForFunction(
    () => {
      const a = window.__wavezzAudio
      return Boolean(a && a.currentTime > 1 && !a.paused && a.duration > 0)
    },
    null,
    { timeout: 60000, polling: 250 }
  )
  log('PASS  Playback started in main window')

  // --- Switch windows without minimizing -----------------------------------
  const mainId = await app.evaluate(({ BrowserWindow }, url) => {
    const main = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL() === url)
    if (!main) throw new Error('Could not find the Wavezz window')
    main.focus()
    return main.id
  }, page.url())
  assert(await waitWidgetHidden(), 'Widget should be hidden while Wavezz is focused')
  const playbackBeforeSwitch = await page.evaluate(() => window.__wavezzAudio.currentTime)
  const otherId = await app.evaluate(({ BrowserWindow }, id) => {
    if (!BrowserWindow.fromId(id)?.isFocused()) throw new Error('Wavezz must be focused before switching windows')
    const other = new BrowserWindow({ title: 'Widget focus test', width: 480, height: 320, show: false })
    other.show()
    return other.id
  }, mainId)
  assert(await waitWidgetVisible(), 'Widget did not appear after switching to another window')
  const afterSwitch = await windowsState()
  const backgroundMain = afterSwitch.find((s) => s.url === page.url())
  const otherWindow = afterSwitch.find((s) => s.title === 'Widget focus test')
  const shownMini = afterSwitch.find((s) => s.url.includes('widget.html'))
  assert(backgroundMain?.visible && !backgroundMain.minimized && !backgroundMain.focused, 'Wavezz should stay open in the background')
  assert(otherWindow?.focused && shownMini?.alwaysOnTop && !shownMini.focused, 'Widget should float above the new window without taking focus')
  await page.waitForFunction(
    (before) => !window.__wavezzAudio.paused && window.__wavezzAudio.currentTime > before + 0.25,
    playbackBeforeSwitch,
    { timeout: 10000 }
  )
  log('PASS  Switching windows shows the widget without minimizing Wavezz or interrupting playback')

  await app.evaluate(({ BrowserWindow }, id) => BrowserWindow.fromId(id)?.focus(), mainId)
  assert(await waitWidgetHidden(), 'Widget did not hide after returning to Wavezz')
  await app.evaluate(({ BrowserWindow }, id) => BrowserWindow.fromId(id)?.destroy(), otherId)
  log('PASS  Returning focus to Wavezz hides the widget')

  // --- Minimize -> floating widget ------------------------------------------
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows().find((w) => !w.webContents.getURL().includes('widget.html'))?.minimize()
  })
  assert(await waitWidgetVisible(), 'Widget window did not become visible after minimize')
  const mini = await widgetPage()
  assert(mini, 'Widget page not found')
  attach(mini, 'mini')
  await mini.waitForSelector('[data-testid="mini-toggle"]', { timeout: 15000 })
  await mini.waitForSelector('[data-testid="mini-expand"]', { timeout: 15000 })
  const collapsedSize = await widgetBounds()
  assert(collapsedSize && collapsedSize.width === 96 && collapsedSize.height === 96, `Collapsed widget should be 96x96, got ${collapsedSize?.width}x${collapsedSize?.height}`)
  log('PASS  Collapsed widget visible after minimize (badge + disc), 96px')
  await mini.screenshot({ path: join(shots, 'mini-collapsed.png'), omitBackground: true })
  // Corner pixels must be (near-)fully transparent: no square wash behind disc.
  const cornerAlphas = await mini.evaluate(async (b64) => {
    const img = new Image()
    img.src = `data:image/png;base64,${b64}`
    await img.decode()
    const canvas = document.createElement('canvas')
    canvas.width = img.naturalWidth
    canvas.height = img.naturalHeight
    const ctx = canvas.getContext('2d')
    if (!ctx) return []
    ctx.drawImage(img, 0, 0)
    const w = canvas.width
    const h = canvas.height
    // Corner-ish points only: edge midpoints land on the disc itself.
    const pts = [[2, 2], [w - 3, 2], [2, h - 3], [w - 3, h - 3], [6, 6], [w - 7, 6], [6, h - 7]]
    return pts.map(([x, y]) => ctx.getImageData(x, y, 1, 1).data[3])
  }, readFileSync(join(shots, 'mini-collapsed.png')).toString('base64'))
  assert(
    cornerAlphas.length > 0 && Math.max(...cornerAlphas) < 16,
    `Collapsed window corners should be transparent, got alpha ${cornerAlphas.join(',')}`
  )
  log('PASS  Collapsed window corners are fully transparent (no square wash)')

  // Badge pauses/resumes without expanding.
  await mini.click('[data-testid="mini-toggle"]')
  await page.waitForFunction(() => window.__wavezzAudio?.paused === true, null, { timeout: 10000 })
  log('PASS  Collapsed badge pauses playback')
  assert(await mini.locator('[data-testid="mini-expand"]').isVisible(), 'Widget expanded unexpectedly on badge click')
  await mini.click('[data-testid="mini-toggle"]')
  await page.waitForFunction(() => window.__wavezzAudio?.paused === false, null, { timeout: 10000 })
  log('PASS  Collapsed badge resumes playback')

  // Dragging the disc moves the window and must NOT expand it.
  const boundsBeforeDrag = await widgetBounds()
  const discBox = await mini.locator('[data-testid="mini-expand"]').boundingBox()
  assert(discBox, 'Collapsed disc has no bounding box')
  const discCx = discBox.x + discBox.width / 2
  const discCy = discBox.y + discBox.height / 2
  await mini.mouse.move(discCx, discCy)
  await mini.mouse.down()
  // Drag left: the widget defaults to the bottom-right corner, so rightward
  // travel is clamped by the work area.
  await mini.mouse.move(discCx - 70, discCy + 16, { steps: 8 })
  await mini.mouse.up()
  await mini.waitForTimeout(500)
  const boundsAfterDrag = await widgetBounds()
  assert(boundsBeforeDrag && boundsAfterDrag, 'Widget bounds unavailable during drag check')
  assert(
    boundsAfterDrag.x <= boundsBeforeDrag.x - 30,
    `Disc drag did not move window (${boundsBeforeDrag.x} -> ${boundsAfterDrag.x})`
  )
  assert(
    await mini.locator('[data-testid="mini-expand"]').isVisible().catch(() => false),
    'Widget expanded after a drag instead of staying collapsed'
  )
  log('PASS  Dragging collapsed disc moves window without expanding')

  // --- Expand ----------------------------------------------------------------
  const collapsedBeforeExpand = await widgetBounds()
  await mini.click('[data-testid="mini-expand"]')
  await mini.waitForSelector('[data-testid="mini-expanded"]', { timeout: 15000 })
  await mini.waitForTimeout(600)
  const expandedSize = await widgetBounds()
  assert(expandedSize && expandedSize.width === 560, `Expanded widget should settle at 560 wide, got ${expandedSize?.width}`)
  const mainTitle = await page.textContent('[data-testid="player-title"]')
  const miniText = await mini.locator('[data-testid="mini-expanded"]').innerText()
  assert(miniText.includes(mainTitle?.trim() ?? ''), 'Expanded widget title does not match main player')
  log('PASS  Expanded widget shows current track:', mainTitle?.trim())
  await mini.screenshot({ path: join(shots, 'mini-expanded.png'), omitBackground: true })
  const expandedCornerAlphas = await mini.evaluate(async (b64) => {
    const img = new Image()
    img.src = `data:image/png;base64,${b64}`
    await img.decode()
    const canvas = document.createElement('canvas')
    canvas.width = img.naturalWidth
    canvas.height = img.naturalHeight
    const ctx = canvas.getContext('2d')
    if (!ctx) return []
    ctx.drawImage(img, 0, 0)
    const w = canvas.width
    const h = canvas.height
    const pts = [[1, 1], [w - 2, 1], [1, h - 2], [w - 2, h - 2]]
    return pts.map(([x, y]) => ctx.getImageData(x, y, 1, 1).data[3])
  }, readFileSync(join(shots, 'mini-expanded.png')).toString('base64'))
  assert(
    expandedCornerAlphas.length > 0 && Math.max(...expandedCornerAlphas) < 16,
    `Expanded card corners should be transparent (no shadow wash), got alpha ${expandedCornerAlphas.join(',')}`
  )
  log('PASS  Expanded card corners are fully transparent (no shadow-clipped square)')

  // Like toggle round-trips through the main renderer likes store.
  const like = mini.locator('[data-testid="mini-like"]')
  const wasLiked = (await like.getAttribute('aria-pressed')) === 'true'
  await like.click()
  await mini.waitForFunction(
    (prev) => document.querySelector('[data-testid="mini-like"]')?.getAttribute('aria-pressed') !== prev,
    String(wasLiked),
    { timeout: 10000 }
  )
  log('PASS  Like toggles from widget (aria-pressed changed)')
  await like.click()
  await mini.waitForFunction(
    (prev) => document.querySelector('[data-testid="mini-like"]')?.getAttribute('aria-pressed') === prev,
    String(wasLiked),
    { timeout: 10000 }
  )

  // Shuffle + repeat buttons respond.
  const shuffle = mini.getByRole('button', { name: 'Shuffle' })
  await shuffle.click()
  await mini.waitForFunction(
    () => document.querySelector('[data-testid="mini-expanded"]') && [...document.querySelectorAll('button')].some((b) => b.getAttribute('aria-label') === 'Shuffle' && b.getAttribute('aria-pressed') === 'true'),
    null,
    { timeout: 10000 }
  ).catch(async () => {
    // Fall back to main store state.
    const on = await page.evaluate(async () => (await window.wavezz.settings.get()).shuffle === true)
    assert(on, 'Shuffle did not turn on')
  })
  log('PASS  Shuffle toggles from widget')

  // Seek via the widget slider (range input).
  const seek = mini.getByRole('slider', { name: 'Seek' })
  const seekBox = await seek.boundingBox()
  assert(seekBox, 'Seek slider has no bounding box')
  await seek.click({ position: { x: seekBox.width / 2, y: seekBox.height / 2 } })
  await page.waitForFunction(() => {
    const audio = window.__wavezzAudio
    return audio?.currentTime > audio?.duration * 0.4 && audio.currentTime < audio.duration * 0.6
  }, null, { timeout: 10000 })
  log('PASS  Seek from widget moves playback position')

  // Volume + mute from the widget reach the real <audio> element.
  const volumeSlider = mini.getByRole('slider', { name: 'Volume' })
  const volumeBox = await volumeSlider.boundingBox()
  assert(volumeBox, 'Volume slider has no bounding box')
  await volumeSlider.click({ position: { x: volumeBox.width * 0.4, y: volumeBox.height / 2 } })
  await page.waitForFunction(() => {
    const v = window.__wavezzAudio?.volume
    return typeof v === 'number' && v > 0.3 && v < 0.5
  }, null, { timeout: 10000 })
  log('PASS  Volume from widget reaches audio element')
  await mini.getByRole('button', { name: 'Mute' }).click()
  await page.waitForFunction(() => window.__wavezzAudio?.muted === true, null, { timeout: 10000 })
  await mini.getByRole('button', { name: 'Unmute' }).click()
  await page.waitForFunction(() => window.__wavezzAudio?.muted === false, null, { timeout: 10000 })
  log('PASS  Mute/unmute from widget')

  // Repeat cycles off -> all -> one -> off.
  await mini.getByRole('button', { name: 'Repeat off' }).click()
  await mini.getByRole('button', { name: 'Repeat all' }).waitFor({ timeout: 10000 })
  await mini.getByRole('button', { name: 'Repeat all' }).click()
  await mini.getByRole('button', { name: 'Repeat one' }).waitFor({ timeout: 10000 })
  await mini.getByRole('button', { name: 'Repeat one' }).click()
  await mini.getByRole('button', { name: 'Repeat off' }).waitFor({ timeout: 10000 })
  log('PASS  Repeat cycles all modes from widget')

  // Next track from widget.
  const titleBefore = await page.textContent('[data-testid="player-title"]')
  await mini.getByRole('button', { name: 'Next track' }).click()
  await page.waitForFunction(
    (prev) => document.querySelector('[data-testid="player-title"]')?.textContent !== prev,
    titleBefore,
    { timeout: 45000 }
  )
  log('PASS  Next from widget:', await page.textContent('[data-testid="player-title"]'))

  // Previous from widget (rewind first so prev() goes to the prior track).
  await page.evaluate(() => {
    if (window.__wavezzAudio) window.__wavezzAudio.currentTime = 1
  })
  await page.waitForTimeout(600)
  await mini.getByRole('button', { name: 'Previous track' }).click()
  await page.waitForFunction(
    (prev) => document.querySelector('[data-testid="player-title"]')?.textContent === prev,
    titleBefore,
    { timeout: 45000 }
  )
  log('PASS  Previous from widget returns to prior track')

  // Dragging the expanded card by its empty header area moves the window.
  const expandedBefore = await widgetBounds()
  const cardBox = await mini.locator('[data-testid="mini-expanded"]').boundingBox()
  assert(cardBox, 'Expanded card has no bounding box')
  const gx = cardBox.x + 74
  const gy = cardBox.y + 75
  await mini.mouse.move(gx, gy)
  await mini.mouse.down()
  // Drag left: expanded window sits clamped at the work area's right edge.
  await mini.mouse.move(gx - 60, gy + 8, { steps: 8 })
  await mini.mouse.up()
  await mini.waitForTimeout(500)
  const expandedAfter = await widgetBounds()
  assert(
    expandedBefore && expandedAfter && expandedAfter.x <= expandedBefore.x - 25,
    `Expanded drag did not move window (${expandedBefore?.x} -> ${expandedAfter?.x})`
  )
  log('PASS  Dragging expanded card moves window')

  // --- Collapse / hide / reopen cycle ----------------------------------------
  await mini.click('[data-testid="mini-collapse"]')
  await mini.waitForSelector('[data-testid="mini-expand"]', { timeout: 10000 })
  await mini.waitForTimeout(600)
  const collapsedAfter = await widgetBounds()
  assert(
    collapsedAfter &&
      collapsedBeforeExpand &&
      Math.abs(collapsedAfter.x - collapsedBeforeExpand.x) <= 8 &&
      Math.abs(collapsedAfter.y - collapsedBeforeExpand.y) <= 8,
    `Collapse should restore pre-expand position (${collapsedBeforeExpand?.x},${collapsedBeforeExpand?.y} -> ${collapsedAfter?.x},${collapsedAfter?.y})`
  )
  log('PASS  Collapse button returns to disc at the exact pre-expand position')

  // Esc collapses the expanded card.
  await mini.click('[data-testid="mini-expand"]')
  await mini.waitForSelector('[data-testid="mini-expanded"]', { timeout: 10000 })
  await mini.waitForTimeout(400)
  await mini.keyboard.press('Escape')
  await mini.waitForSelector('[data-testid="mini-expand"]', { timeout: 10000 })
  log('PASS  Escape collapses expanded widget to disc')

  // Clicking the disc (non-interactive area) collapses again — toggle behavior.
  await mini.click('[data-testid="mini-expand"]')
  await mini.waitForSelector('[data-testid="mini-expanded"]', { timeout: 10000 })
  await mini.waitForTimeout(400)
  await mini.locator('[data-testid="mini-expanded"]').click({ position: { x: 74, y: 75 } })
  await mini.waitForSelector('[data-testid="mini-expand"]', { timeout: 10000 })
  log('PASS  Clicking expanded disc collapses back to disc')

  await mini.click('[data-testid="mini-expand"]')
  await mini.waitForSelector('[data-testid="mini-expanded"]', { timeout: 10000 })
  await mini.click('[data-testid="mini-hide"]')
  assert(await waitWidgetHidden(), 'Widget did not hide via minus button')
  log('PASS  Minus button hides widget while main stays minimized')

  // Restoring the main window hides it anyway; re-minimize shows it again.
  await app.evaluate(({ BrowserWindow }) => {
    const main = BrowserWindow.getAllWindows().find((w) => !w.webContents.getURL().includes('widget.html'))
    main?.restore()
    main?.show()
  })
  await page.waitForTimeout(500)
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows().find((w) => !w.webContents.getURL().includes('widget.html'))?.minimize()
  })
  assert(await waitWidgetVisible(), 'Widget did not reappear on second minimize')
  log('PASS  Widget reappears on next minimize')

  // --- Open Full App -----------------------------------------------------------
  const mini2 = (await widgetPage()) ?? mini
  const homeBeforeOpenFull = await widgetBounds()
  await mini2.waitForSelector('[data-testid="mini-expand"]', { timeout: 15000 }).catch(() => {})
  if (await mini2.locator('[data-testid="mini-expand"]').isVisible().catch(() => false)) {
    await mini2.click('[data-testid="mini-expand"]')
    await mini2.waitForSelector('[data-testid="mini-expanded"]', { timeout: 10000 })
  }
  await mini2.click('[data-testid="mini-open-full"]')
  await page.waitForTimeout(800)
  const states = await windowsState()
  const mainState = states.find((s) => !s.url.includes('widget.html'))
  assert(mainState && !mainState.minimized && mainState.visible, 'Main window not restored by Open Full App')
  assert(await waitWidgetHidden(), 'Widget still visible after Open Full App')
  log('PASS  Open Full App restores main window and hides widget')

  // Regression: hiding via Open Full App while expanded must not lose the
  // disc's home position — minimizing again restores it there, not center.
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows().find((w) => !w.webContents.getURL().includes('widget.html'))?.minimize()
  })
  assert(await waitWidgetVisible(), 'Widget did not reappear after Open Full App cycle')
  await mini2.waitForTimeout(400)
  const homeAfterOpenFull = await widgetBounds()
  assert(
    homeBeforeOpenFull &&
      homeAfterOpenFull &&
      homeAfterOpenFull.width === 96 &&
      Math.abs(homeAfterOpenFull.x - homeBeforeOpenFull.x) <= 8 &&
      Math.abs(homeAfterOpenFull.y - homeBeforeOpenFull.y) <= 8,
    `Disc should return home after Open Full App (${homeBeforeOpenFull?.x},${homeBeforeOpenFull?.y} -> ${homeAfterOpenFull?.x},${homeAfterOpenFull?.y})`
  )
  log('PASS  Disc returns to its pre-expand home position after Open Full App + minimize')

  // --- Toggle off hides it -------------------------------------------------------
  await app.evaluate(({ BrowserWindow }) => {
    BrowserWindow.getAllWindows().find((w) => !w.webContents.getURL().includes('widget.html'))?.minimize()
  })
  assert(await waitWidgetVisible(), 'Widget did not show before toggle-off check')
  await page.evaluate(async () => {
    await window.wavezz.settings.set({ miniWidgetEnabled: false })
  })
  assert(await waitWidgetHidden(), 'Widget did not hide after setting turned off')
  log('PASS  Turning the setting off hides a visible widget')
  await app.evaluate(({ BrowserWindow }) => {
    const main = BrowserWindow.getAllWindows().find((w) => !w.webContents.getURL().includes('widget.html'))
    main?.restore()
    main?.show()
  })

  const relevant = errors.filter((e) => !/Autofill|DevTools|GPU|dbus|libva/i.test(e))
  if (relevant.length) {
    console.log('\nRenderer errors:')
    for (const e of relevant) console.log('  ' + e)
  }
  console.log('\nMINI WIDGET E2E PASSED')
  console.log('Screenshots:', shots)
} catch (err) {
  console.error('\nMINI WIDGET E2E FAILED:', err.message)
  process.exitCode = 1
} finally {
  await app?.close().catch(() => {})
  await vite.close().catch(() => {})
  await rm(profile, { recursive: true, force: true, maxRetries: 4 })
}
