import type { UpdateInfo } from '../../shared/types'

const repo = 'Asif616/Wavezz'
const stableVersion = /^(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/

export function isReleaseVersion(value: unknown): value is string {
  return typeof value === 'string' && value.trim() === value && stableVersion.test(value)
}

export function releaseUrl(version: unknown): string {
  if (!isReleaseVersion(version)) throw new Error('Invalid release version.')
  return `https://github.com/${repo}/releases/tag/v${version}`
}

function newer(candidate: string, installed: string): boolean {
  const current = installed.split(/[+-]/, 1)[0]
  if (!isReleaseVersion(current)) return false
  const received = candidate.split('.').map(Number)
  const local = current.split('.').map(Number)
  for (let i = 0; i < local.length; i++) {
    if (received[i] !== local[i]) return received[i] > local[i]
  }
  return installed.startsWith(`${current}-`)
}

export function createUpdateChecker(installed: string) {
  let pending: Promise<UpdateInfo | null> | undefined
  let cached: UpdateInfo | null = null
  let checkedAt = 0

  async function fetchUpdate(): Promise<UpdateInfo | null> {
    const response = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
      headers: { Accept: 'application/vnd.github+json' },
      signal: AbortSignal.timeout(6000)
    })
    if (response.status === 404) return null
    if (!response.ok) throw new Error('GitHub is unavailable.')
    const release = await response.json() as { tag_name?: unknown; draft?: unknown; prerelease?: unknown } | null
    const version = typeof release?.tag_name === 'string' && release.tag_name.startsWith('v')
      ? release.tag_name.slice(1)
      : null
    if (release?.draft || release?.prerelease || !isReleaseVersion(version)) return null
    return newer(version, installed) ? { version } : null
  }

  return (force = false): Promise<UpdateInfo | null> => {
    if (pending) return pending
    if (!force && Date.now() - checkedAt < 60 * 60 * 1000) return Promise.resolve(cached)
    pending = fetchUpdate()
      .then((update) => {
        checkedAt = Date.now()
        return (cached = update)
      })
      .finally(() => { pending = undefined })
    return pending
  }
}
