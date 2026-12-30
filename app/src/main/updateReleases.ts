import { projectRepository } from '../shared/project'
import type { UpdateChannel } from '../shared/types'
import { readReleaseManifest, releaseDigest, releaseSize } from './releaseManifest'

const releasesApi = `${projectRepository.replace('://github.com/', '://api.github.com/repos/')}/releases`
const releasesPage = `${projectRepository}/releases`
const versionPattern = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-beta\.([1-9]\d*))?$/

function releaseVersion(version: string): number[] | undefined {
  const match = versionPattern.exec(version)
  if (!match || match[0] !== version) return undefined
  // A stable release sorts after every beta of the same major, minor and patch.
  const numbers = match.slice(1, 4).map(Number)
  if (match[4] !== undefined) numbers.push(Number(match[4]))
  if (!numbers.every(Number.isSafeInteger)) return undefined
  if (numbers.length === 3) numbers.push(Infinity)
  return numbers
}

function compareVersions(candidate: number[], current: number[]): number {
  const firstDifference = candidate.findIndex((part, index) => part !== current[index])
  if (firstDifference === -1) return 0
  return candidate[firstDifference] > current[firstDifference] ? 1 : -1
}

export function installerAsset(platform: string, arch: string): string | undefined {
  if (platform === 'darwin' && arch === 'arm64') return 'Yogurt-mac-arm64.dmg'
  if (platform === 'win32' && arch === 'x64') return 'Yogurt-windows-x64.exe'
  return undefined
}

export type ReleaseInstaller = { version: string; url: string; beta: boolean; sha256: string; size: number; mirror?: boolean }
type ReleaseResult = { state: 'latest' | 'no-release' } | { state: 'available'; installer: ReleaseInstaller }
type RequestRelease = (url: string, init: RequestInit) => Promise<Response>

export function officialInstallerUrl(version: string, asset: string): string {
  return `${releasesPage}/download/v${version}/${asset}`
}

function releaseFile(assets: unknown, name: string): { size: number; digest?: string } | undefined {
  if (!Array.isArray(assets)) return
  return assets.find(asset => asset?.name === name && asset.state === 'uploaded' && releaseSize(asset.size))
}

async function readReleaseText(response: Response): Promise<string> {
  if (!response.body) throw new Error('Empty release metadata')
  const reader = response.body.getReader()
  const parts: Uint8Array[] = []
  let size = 0
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) return Buffer.concat(parts).toString('utf8')
      size += value.length
      if (size > 32 * 1024) throw new Error('Release metadata is too large')
      parts.push(value)
    }
  } finally { await reader.cancel().catch(() => {}) }
}

// A GitHub asset digest checks the bytes, but a Windows installer may have no
// publisher certificate. Require the app's release key to authorize the exact
// version, filename, length and digest as well, including on a cached download.
export async function confirmWindowsRelease(request: RequestRelease, installer: ReleaseInstaller, asset: string, signal: AbortSignal) {
  // Mirror metadata was already authenticated with readReleaseManifest.
  if (installer.mirror || asset !== installerAsset('win32', 'x64')) return
  const response = await request(officialInstallerUrl(installer.version, 'update-manifest.json'), {
    redirect: 'follow', signal: AbortSignal.any([signal, AbortSignal.timeout(20_000)]),
  })
  if (!response.ok) throw new Error(`GitHub update manifest returned HTTP ${response.status}`)
  const signed = readReleaseManifest(JSON.parse(await readReleaseText(response)), asset)
  if (signed.version !== installer.version || signed.size !== installer.size || signed.sha256 !== installer.sha256) {
    throw new Error('Installer does not match the signed release')
  }
}

async function releaseChecksum(request: RequestRelease, version: string, asset: string, init: RequestInit): Promise<string> {
  const response = await request(officialInstallerUrl(version, 'SHA256SUMS.txt'), { ...init, redirect: 'follow' })
  if (!response.ok) throw new Error(`GitHub checksums returned HTTP ${response.status}`)
  const matches = (await readReleaseText(response)).split(/\r?\n/).map(line => /^([0-9a-f]{64})\s+\*?([^\s]+)$/.exec(line))
    .filter(match => match?.[2] === asset)
  if (matches.length !== 1 || !matches[0]) throw new Error('Missing installer checksum')
  return matches[0][1]
}

export function normalizeUpdateMirror(value: string): string {
  const url = new URL(value.trim())
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) throw new Error('Invalid update mirror')
  return url.href.replace(/\/+$/, '') + '/'
}

export async function findMirroredInstaller(request: RequestRelease, current: string, channel: UpdateChannel, asset: string, mirror: string,
  signal: AbortSignal): Promise<ReleaseResult> {
  const running = releaseVersion(current)
  if (!running) throw new Error('Unrecognized release version')
  const base = normalizeUpdateMirror(mirror)
  const channels = channel === 'stable' ? ['stable'] : ['stable', 'beta']
  const results = await Promise.allSettled(channels.map(async name => {
    const response = await request(new URL(`${name}.json`, base).href, { signal, credentials: 'omit', redirect: 'error', cache: 'no-store' })
    if (response.status === 404) return
    if (!response.ok) throw new Error(`Update mirror returned HTTP ${response.status}`)
    const file = readReleaseManifest(JSON.parse(await readReleaseText(response)), asset)
    const parts = releaseVersion(file.version), beta = !!parts && parts[3] !== Infinity
    if (!parts || beta !== (name === 'beta')) throw new Error('Invalid release channel on update mirror')
    const installer: ReleaseInstaller = { ...file, beta, url: new URL(`v${file.version}/${asset}`, base).href, mirror: true }
    return { parts, installer }
  }))
  signal.throwIfAborted()
  const found = results.flatMap(result => result.status === 'fulfilled' && result.value ? [result.value] : [])
  const latest = found.sort((a, b) => compareVersions(b.parts, a.parts))[0]
  if (latest) return compareVersions(latest.parts, running) > 0 ? { state: 'available', installer: latest.installer } : { state: 'latest' }
  const error = results.find(result => result.status === 'rejected')
  if (error) throw error.reason
  return { state: 'no-release' }
}

async function latestStableTag(request: RequestRelease, init: RequestInit): Promise<string | undefined> {
  const response = await request(`${releasesPage}/latest`, {
    ...init, redirect: 'follow', headers: { Accept: 'application/json' },
  })
  if (response.status === 404) return undefined
  if (!response.ok) throw new Error(`GitHub stable release page returned HTTP ${response.status}`)
  const body = await response.json()
  if (typeof body?.tag_name === 'string' && body.tag_name.startsWith('v')) return body.tag_name.slice(1)
  // With no stable release, GitHub redirects /latest to the release index.
  if (body?.payload?.releasesIndexRoute) return undefined
  throw new Error('Invalid GitHub stable release response')
}

async function recentTags(request: RequestRelease, init: RequestInit): Promise<string[]> {
  const response = await request(`${releasesPage}.atom`, init)
  if (!response.ok) throw new Error(`GitHub release feed returned HTTP ${response.status}`)
  const feed = await response.text()
  if (!feed.includes('</feed>')) throw new Error('Invalid GitHub release feed')
  return Array.from(feed.matchAll(/<id>tag:github\.com,2008:Repository\/\d+\/v([^<]+)<\/id>/g), match => match[1])
}

// The public release pages use a separate request budget from the JSON API.
// GitHub includes bare tags in Atom. Verify the installer before offering any of them.
async function checkReleasePages(
  request: RequestRelease, running: number[], channel: UpdateChannel, asset: string, init: RequestInit,
): Promise<ReleaseResult> {
  const [stable, tags] = await Promise.all([
    latestStableTag(request, init),
    channel === 'beta' ? recentTags(request, init) : Promise.resolve<string[]>([]),
  ])
  if (stable) tags.push(stable)
  const candidates = [...new Set(tags)].flatMap(version => {
    const parts = releaseVersion(version)
    if (!parts || (channel === 'stable' && parts[3] !== Infinity)) return []
    return [{ version, parts }]
  }).sort((a, b) => compareVersions(b.parts, a.parts))

  for (const { version, parts } of candidates) {
    const url = officialInstallerUrl(version, asset)
    const response = await request(url, { ...init, method: 'HEAD', redirect: 'follow' })
    if (response.status === 404) continue
    if (!response.ok) throw new Error(`GitHub installer returned HTTP ${response.status}`)
    const size = Number(response.headers.get('content-length'))
    if (!response.headers.get('content-disposition')?.startsWith('attachment;') || !releaseSize(size)) continue
    if (compareVersions(parts, running) <= 0) return { state: 'latest' }
    const sha256 = await releaseChecksum(request, version, asset, init)
    return { state: 'available', installer: { version, beta: parts[3] !== Infinity, url, sha256, size } }
  }
  return { state: 'no-release' }
}

export async function findReleaseInstaller(
  request: RequestRelease,
  current: string,
  channel: UpdateChannel,
  assetName: string,
  signal: AbortSignal,
): Promise<ReleaseResult> {
  const running = releaseVersion(current)
  if (!running) throw new Error('Unrecognized release version')
  let bestVersion = running
  let best: Omit<ReleaseInstaller, 'sha256'> & { sha256?: string } | undefined
  let hasRelease = false
  const init: RequestInit = { signal, credentials: 'omit', redirect: 'error' }
  for (let page = 1; ; page++) {
    const response = await request(`${releasesApi}?per_page=100&page=${page}`, {
      ...init,
      headers: { Accept: 'application/vnd.github+json' },
    })
    if (response.status === 403 || response.status === 429) return checkReleasePages(request, running, channel, assetName, init)
    if (!response.ok) throw new Error(`GitHub releases returned HTTP ${response.status}`)
    const releases: unknown = await response.json()
    if (!Array.isArray(releases)) throw new Error('Invalid GitHub release list')
    for (const release of releases) {
      if (release?.draft !== false || typeof release.tag_name !== 'string' || !release.tag_name.startsWith('v')) continue
      const version = release.tag_name.slice(1)
      const parts = releaseVersion(version)
      if (!parts) continue
      const beta = parts[3] !== Infinity
      if (release.prerelease !== beta || (beta && channel === 'stable')) continue
      const file = releaseFile(release.assets, assetName)
      if (!file) continue
      hasRelease = true
      if (compareVersions(parts, bestVersion) <= 0) continue
      bestVersion = parts
      const sha256 = typeof file.digest === 'string' && file.digest.startsWith('sha256:') ? file.digest.slice(7) : undefined
      best = { version, beta, url: officialInstallerUrl(version, assetName), size: file.size, sha256: releaseDigest(sha256) ? sha256 : undefined }
    }
    if (releases.length < 100) break
  }
  if (best) return { state: 'available', installer: { ...best, sha256: best.sha256 ?? await releaseChecksum(request, best.version, assetName, init) } }
  return { state: hasRelease ? 'latest' : 'no-release' }
}
