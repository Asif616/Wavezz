import type { UpdateAsset, UpdateInfo } from '../../shared/types'

const repo = 'Asif616/Wavezz'
const stableVersion = /^(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/

export function isReleaseVersion(value: unknown): value is string {
  return typeof value === 'string' && value.trim() === value && stableVersion.test(value)
}

export function releaseUrl(version: unknown): string {
  if (!isReleaseVersion(version)) throw new Error('Invalid release version.')
  return `https://github.com/${repo}/releases/tag/v${version}`
}

export function isNewerVersion(candidate: string, installed: string): boolean {
  const current = installed.split(/[+-]/, 1)[0]
  if (!isReleaseVersion(current) || !isReleaseVersion(candidate)) return false
  const received = candidate.split('.').map(Number)
  const local = current.split('.').map(Number)
  for (let i = 0; i < local.length; i++) {
    if (received[i] !== local[i]) return received[i] > local[i]
  }
  return installed.startsWith(`${current}-`)
}

const newer = isNewerVersion

function cleanLine(line: string): string {
  return line
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<[^>]+>/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .trim()
}

/**
 * Extract a short "What's new" list from a GitHub release body.
 * Release notes are authored in docs/release-notes/v<version>.md and published
 * as the release body by the release workflow. Prefers bullets under a
 * "What's new / Changes / Highlights" heading; otherwise takes leading bullets,
 * then plain paragraphs. Returns at most 8 short, de-duplicated lines.
 */
export function parseReleaseNotes(body: unknown): string[] {
  if (typeof body !== 'string' || !body.trim()) return []
  const lines = body.split(/\r?\n/)

  const collect = (source: string[]): string[] => {
    const out: string[] = []
    const seen = new Set<string>()
    for (const raw of source) {
      const cleaned = cleanLine(raw)
      const text = cleaned.replace(/^[-*+]\s+/, '').replace(/^\d+[.)]\s+/, '').trim()
      if (!text || text.startsWith('#')) continue
      if (/full changelog/i.test(text)) continue
      if (out.length >= 8) break
      const key = text.toLowerCase()
      if (seen.has(key)) continue
      seen.add(key)
      out.push(text.length > 240 ? `${text.slice(0, 237)}…` : text)
    }
    return out
  }

  const headingAt = lines.findIndex((line) => /^#{1,6}\s+.*(what'?s new|changes|highlights|improvements)/i.test(line.trim()))
  if (headingAt >= 0) {
    const section: string[] = []
    for (let i = headingAt + 1; i < lines.length; i++) {
      if (/^#{1,6}\s+/.test(lines[i].trim()) && section.length > 0) break
      section.push(lines[i])
    }
    const fromSection = collect(section)
    if (fromSection.length) return fromSection
  }

  const bullets = lines.filter((line) => /^\s*[-*+]\s+/.test(line) || /^\s*\d+[.)]\s+/.test(line))
  const fromBullets = collect(bullets)
  if (fromBullets.length) return fromBullets

  return collect(lines).slice(0, 3)
}

export function findUpdateAsset(assets: unknown, version: string): UpdateAsset | undefined {
  if (!isReleaseVersion(version) || !Array.isArray(assets)) return undefined
  const expectedNames = new Set([`Wavezz-Setup-${version}.exe`, 'Wavezz-Setup.exe'])
  const prefix = `https://github.com/${repo}/releases/download/v${version}/`
  for (const raw of assets) {
    const asset = raw as { name?: unknown; browser_download_url?: unknown; size?: unknown } | null
    if (!asset || typeof asset.name !== 'string' || !expectedNames.has(asset.name)) continue
    if (typeof asset.browser_download_url !== 'string' || !asset.browser_download_url.startsWith(prefix)) continue
    const update: UpdateAsset = { name: asset.name, url: asset.browser_download_url }
    if (typeof asset.size === 'number' && Number.isFinite(asset.size) && asset.size > 0) update.size = Math.floor(asset.size)
    return update
  }
  return undefined
}

interface GithubRelease {
  tag_name?: unknown
  draft?: unknown
  prerelease?: unknown
  body?: unknown
  published_at?: unknown
  assets?: unknown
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
    const release = (await response.json()) as GithubRelease | null
    const version = typeof release?.tag_name === 'string' && release.tag_name.startsWith('v')
      ? release.tag_name.slice(1)
      : null
    if (release?.draft || release?.prerelease || !isReleaseVersion(version)) return null
    if (!newer(version, installed)) return null
    const info: UpdateInfo = { version, notes: parseReleaseNotes(release?.body) }
    if (typeof release?.published_at === 'string' && release.published_at.trim()) info.publishedAt = release.published_at
    const asset = findUpdateAsset(release?.assets, version)
    if (asset) info.asset = asset
    return info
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
