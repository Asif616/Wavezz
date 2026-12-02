import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, rename, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const binDir = join(root, 'resources', 'bin')
const exe = join(binDir, 'yt-dlp.exe')

const RELEASE = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download'

if (process.env.WAVEZZ_SKIP_YTDLP) {
  console.log('[wavezz] skipping yt-dlp download (WAVEZZ_SKIP_YTDLP set)')
  process.exit(0)
}

if (existsSync(exe) && !process.argv.includes('--force')) {
  try {
    const version = execFileSync(exe, ['--version'], { timeout: 15000 }).toString().trim()
    console.log(`[wavezz] yt-dlp ready (${version})`)
    process.exit(0)
  } catch {
    console.warn('[wavezz] existing yt-dlp is not runnable, re-downloading')
  }
}

await mkdir(binDir, { recursive: true })

async function download(url, label) {
  console.log(`[wavezz] downloading ${label}…`)
  const res = await fetch(url, { redirect: 'follow' })
  if (!res.ok) throw new Error(`HTTP ${res.status} while downloading ${label}`)
  const total = Number(res.headers.get('content-length') || 0)
  const chunks = []
  let received = 0
  for await (const chunk of res.body) {
    chunks.push(Buffer.from(chunk))
    received += chunk.length
    if (total) {
      const pct = Math.floor((received / total) * 100)
      process.stdout.write(`\r[wavezz] ${label}: ${pct}%   `)
    }
  }
  process.stdout.write('\n')
  return Buffer.concat(chunks)
}

try {
  const sums = await (await fetch(`${RELEASE}/SHA2-256SUMS`)).text()
  const line = sums
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l.endsWith('yt-dlp.exe'))
  const expected = line?.split(/\s+/)[0]

  const buf = await download(`${RELEASE}/yt-dlp.exe`, 'yt-dlp.exe')
  const actual = createHash('sha256').update(buf).digest('hex')

  if (expected && actual !== expected) {
    throw new Error(`checksum mismatch: expected ${expected}, got ${actual}`)
  }

  const tmp = `${exe}.download`
  await writeFile(tmp, buf)
  await rm(exe, { force: true })
  await rename(tmp, exe)
  const version = execFileSync(exe, ['--version'], { timeout: 15000 }).toString().trim()
  console.log(`[wavezz] yt-dlp ${version} installed (sha256 ${actual.slice(0, 12)}…)`)
} catch (err) {
  console.error(`\n[wavezz] Could not install yt-dlp: ${err.message}`)
  console.error('[wavezz] Run `npm run setup` once you have network access, then retry.')
  process.exitCode = 1
}
