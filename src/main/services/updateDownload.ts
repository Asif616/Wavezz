import { spawn, type ChildProcess } from 'node:child_process'
import { createWriteStream, existsSync, mkdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { basename, join } from 'node:path'
import type { DownloadedUpdate, UpdateInfo, UpdateProgress } from '../../shared/types'
import { writeAtomic } from './playlists'
import { isNewerVersion, isReleaseVersion } from './updates'

interface UpdateMeta extends DownloadedUpdate {
  fileName: string
}

type Checker = (force?: boolean) => Promise<UpdateInfo | null>

export function createUpdateDownloader(dir: string, installedVersion: string, checker: Checker) {
  const metaPath = join(dir, 'update.json')
  let controller: AbortController | null = null
  let pending: Promise<DownloadedUpdate> | null = null
  let child: ChildProcess | null = null

  function readMeta(): UpdateMeta | null {
    try {
      const parsed = JSON.parse(readFileSync(metaPath, 'utf8')) as Partial<UpdateMeta>
      if (!isReleaseVersion(parsed.version)) return null
      if (typeof parsed.fileName !== 'string' || basename(parsed.fileName) !== parsed.fileName) return null
      if (typeof parsed.bytes !== 'number' || !Number.isFinite(parsed.bytes) || parsed.bytes <= 0) return null
      if (!isNewerVersion(parsed.version, installedVersion)) return null
      const path = join(dir, parsed.fileName)
      if (!existsSync(path) || statSync(path).size !== parsed.bytes) return null
      return {
        version: parsed.version,
        fileName: parsed.fileName,
        bytes: parsed.bytes,
        downloadedAt: typeof parsed.downloadedAt === 'number' ? parsed.downloadedAt : Date.now()
      }
    } catch {
      return null
    }
  }

  function clearMeta(): void {
    const meta = (() => {
      try {
        return JSON.parse(readFileSync(metaPath, 'utf8')) as Partial<UpdateMeta>
      } catch {
        return null
      }
    })()
    if (meta?.fileName && basename(meta.fileName) === meta.fileName) {
      rmSync(join(dir, meta.fileName), { force: true })
    }
    rmSync(metaPath, { force: true })
  }

  function downloaded(): DownloadedUpdate | null {
    const meta = readMeta()
    if (!meta) return null
    return { version: meta.version, bytes: meta.bytes, downloadedAt: meta.downloadedAt }
  }

  async function download(version: string, notify: (progress: UpdateProgress) => void): Promise<DownloadedUpdate> {
    if (!isReleaseVersion(version)) throw new Error('Invalid update version.')
    const ready = readMeta()
    if (ready && ready.version === version) {
      notify({ phase: 'ready', version, received: ready.bytes, total: ready.bytes })
      return downloaded()!
    }
    if (pending) return pending

    controller = new AbortController()
    const signal = controller.signal

    const task = (async (): Promise<DownloadedUpdate> => {
      const update = await checker(true)
      if (!update || update.version !== version) throw new Error('This update is no longer available.')
      if (!update.asset) throw new Error('No installer was found for this release.')
      const asset = update.asset
      const fileName = basename(asset.name)
      if (fileName !== asset.name || !/^Wavezz-Setup(?:-[0-9.]+)?\.exe$/.test(fileName)) {
        throw new Error('Unexpected installer file.')
      }

      mkdirSync(dir, { recursive: true })
      const finalPath = join(dir, fileName)
      const tmpPath = join(dir, `.${fileName}.part`)

      const response = await fetch(asset.url, { redirect: 'follow', signal })
      if (!response.ok) throw new Error('Could not download the update.')
      if (!response.body) throw new Error('Empty update download.')

      const total = Number(response.headers.get('content-length')) || asset.size || 0
      let received = 0
      notify({ phase: 'downloading', version, received, total })

      const writer = createWriteStream(tmpPath)
      try {
        const reader = response.body.getReader()
        for (;;) {
          const { done, value } = await reader.read()
          if (done) break
          received += value.byteLength
          if (!writer.write(Buffer.from(value))) {
            await new Promise<void>((resolve) => writer.once('drain', resolve))
          }
          notify({ phase: 'downloading', version, received, total: total || received })
        }
        await new Promise<void>((resolve, reject) => {
          writer.end(() => resolve())
          writer.on('error', reject)
        })
      } catch (err) {
        writer.destroy()
        rmSync(tmpPath, { force: true })
        throw err
      }

      const expected = asset.size && asset.size > 0 ? asset.size : total
      if (received <= 0 || (expected > 0 && received !== expected)) {
        rmSync(tmpPath, { force: true })
        throw new Error('The update download was incomplete.')
      }

      // Replace any older downloaded installer, then record this one.
      const previous = readMeta()
      if (previous && previous.fileName !== fileName) rmSync(join(dir, previous.fileName), { force: true })
      try { rmSync(finalPath, { force: true }) } catch { /* rename below overwrites on Windows via rm */ }
      const { renameSync } = await import('node:fs')
      renameSync(tmpPath, finalPath)

      const meta: UpdateMeta = { version, fileName, bytes: received, downloadedAt: Date.now() }
      mkdirSync(dir, { recursive: true })
      writeAtomic(metaPath, JSON.stringify(meta, null, 2))
      notify({ phase: 'ready', version, received, total: received })
      return { version, bytes: received, downloadedAt: meta.downloadedAt }
    })()

    pending = task
    try {
      return await task
    } catch (err) {
      if (signal.aborted) notify({ phase: 'cancelled', version })
      else notify({ phase: 'error', version, message: err instanceof Error ? err.message : 'Update download failed.' })
      throw err
    } finally {
      if (pending === task) {
        pending = null
        controller = null
      }
    }
  }

  function cancel(): void {
    controller?.abort()
  }

  function install(version: string): void {
    if (!isReleaseVersion(version)) throw new Error('Invalid update version.')
    const meta = readMeta()
    if (!meta || meta.version !== version) throw new Error('Download the update before restarting.')
    const setupPath = join(dir, meta.fileName)
    // Detached /S /restart: the installer waits for this process to exit,
    // installs silently, then launches the new version (see Setup.cs).
    child = spawn(setupPath, ['/S', '/restart'], { detached: true, stdio: 'ignore', windowsHide: true })
    child.on('error', (err) => console.error('[updates] could not launch installer', err))
    child.unref()
  }

  return { downloaded, download, cancel, install, clearMeta }
}
