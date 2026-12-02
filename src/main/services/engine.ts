import { app } from 'electron'
import { execFile } from 'node:child_process'
import { copyFile, mkdir, access } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import type { EngineInfo } from '../../shared/types'

const EXE = 'yt-dlp.exe'

let cache: EngineInfo | null = null

export function bundledEnginePath(): string {
  return app.isPackaged
    ? join(process.resourcesPath, 'bin', EXE)
    : join(app.getAppPath(), 'resources', 'bin', EXE)
}

export function userEnginePath(): string {
  return join(app.getPath('userData'), 'bin', EXE)
}

function run(exe: string, args: string[], timeout = 20000): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    execFile(
      exe,
      args,
      { timeout, windowsHide: true, maxBuffer: 8 * 1024 * 1024 },
      (error, stdout, stderr) => {
        if (error) {
          const err = error as NodeJS.ErrnoException
          const message =
            (stderr || '').trim() || (stdout || '').trim() || err.message || 'yt-dlp failed'
          reject(Object.assign(new Error(message), { code: err.code }))
          return
        }
        resolve({ stdout: String(stdout), stderr: String(stderr) })
      }
    )
  })
}

async function versionOf(exe: string): Promise<string | null> {
  try {
    const { stdout } = await run(exe, ['--version'], 15000)
    return stdout.trim().split(/\r?\n/)[0] || null
  } catch {
    return null
  }
}

/** yt-dlp versions are date based, e.g. 2026.11.23. */
function compareVersions(a: string, b: string): number {
  const left = a.split(/[.\-]/).map((n) => Number(n) || 0)
  const right = b.split(/[.\-]/).map((n) => Number(n) || 0)
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const diff = (left[i] ?? 0) - (right[i] ?? 0)
    if (diff !== 0) return diff
  }
  return 0
}

export async function prepareEngine(): Promise<EngineInfo> {
  const bundled = bundledEnginePath()
  const user = userEnginePath()

  if (!existsSync(bundled)) {
    throw Object.assign(
      new Error('The bundled yt-dlp.exe is missing. Run `npm run setup` (development) or reinstall Wavezz.'),
      { code: 'ENGINE_MISSING' }
    )
  }

  await mkdir(join(app.getPath('userData'), 'bin'), { recursive: true })

  let source: EngineInfo['source'] = 'user'
  const bundledVersion = await versionOf(bundled)
  const userVersion = existsSync(user) ? await versionOf(user) : null

  const needsCopy = !userVersion || (bundledVersion !== null && compareVersions(userVersion, bundledVersion) < 0)

  if (needsCopy) {
    try {
      await access(bundled)
      await copyFile(bundled, user)
    } catch (err) {
      // If copying fails (permissions/AV), fall back to the bundled binary.
      source = 'bundled'
    }
  }

  const path = source === 'bundled' || !existsSync(user) ? bundled : user
  const version = (await versionOf(path)) ?? 'unknown'

  cache = { version, path, source }
  return cache
}

export async function getEngineInfo(): Promise<EngineInfo> {
  if (!cache) return prepareEngine()
  return cache
}

export async function updateEngine(): Promise<EngineInfo> {
  const info = await getEngineInfo()
  if (info.source === 'bundled') {
    throw Object.assign(new Error('The stream engine is read-only in this install. Reinstall Wavezz to update it.'), {
      code: 'ENGINE_READONLY'
    })
  }
  const { stdout, stderr } = await run(info.path, ['-U'], 180000)
  const version = (await versionOf(info.path)) ?? info.version
  cache = { ...info, version }
  const output = `${stdout}\n${stderr}`.trim()
  if (version === info.version && /error|unable|failed/i.test(output)) {
    throw Object.assign(new Error(output.split(/\r?\n/).slice(-2).join(' ')), { code: 'ENGINE_UPDATE_FAILED' })
  }
  return cache
}
