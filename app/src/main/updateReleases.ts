import { projectRepository } from '../shared/project'
import type { UpdateChannel } from '../shared/types'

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

export type ReleaseInstaller = { version: string; url: string; beta: boolean }
type ReleaseResult = { state: 'latest' | 'no-release' } | { state: 'available'; installer: ReleaseInstaller }
type RequestRelease = (url: string, init: RequestInit) => Promise<Response>

function downloadUrl(version: string, asset: string): string {
  return `${releasesPage}/download/v${version}/${asset}`
}

function hasInstaller(assets: unknown, name: string): boolean {
  return Array.isArray(assets) && assets.some((asset: unknown) => !!asset && typeof asset === 'object'
    && 'name' in asset && asset.name === name && 'state' in asset && asset.state === 'uploaded'
    && 'size' in asset && typeof asset.size === 'number' && asset.size > 0)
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
    const url = downloadUrl(version, asset)
    const response = await request(url, { ...init, method: 'HEAD', redirect: 'follow' })
    if (response.status === 404) continue
    if (!response.ok) throw new Error(`GitHub installer returned HTTP ${response.status}`)
    if (!response.headers.get('content-disposition')?.startsWith('attachment;')
      || !(Number(response.headers.get('content-length')) > 0)) continue
    if (compareVersions(parts, running) <= 0) return { state: 'latest' }
    return { state: 'available', installer: { version, beta: parts[3] !== Infinity, url } }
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
  let best: ReleaseInstaller | undefined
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
      if (!hasInstaller(release.assets, assetName)) continue
      hasRelease = true
      if (compareVersions(parts, bestVersion) <= 0) continue
      bestVersion = parts
      best = { version, beta, url: downloadUrl(version, assetName) }
    }
    if (releases.length < 100) break
  }
  if (best) return { state: 'available', installer: best }
  return { state: hasRelease ? 'latest' : 'no-release' }
}
