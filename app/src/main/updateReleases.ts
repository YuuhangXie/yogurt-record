import { projectRepository } from '../shared/project'
import type { UpdateChannel } from '../shared/types'

const releasesApi = `${projectRepository.replace('://github.com/', '://api.github.com/repos/')}/releases`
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

function isNewer(candidate: number[], current: number[]): boolean {
  const firstDifference = candidate.findIndex((part, index) => part !== current[index])
  return firstDifference !== -1 && candidate[firstDifference] > current[firstDifference]
}

export function installerAsset(platform: string, arch: string): string | undefined {
  if (platform === 'darwin' && arch === 'arm64') return 'Yogurt-mac-arm64.dmg'
  if (platform === 'win32' && arch === 'x64') return 'Yogurt-windows-x64.exe'
  return undefined
}

export type ReleaseInstaller = { version: string; url: string; beta: boolean }

function hasInstaller(assets: unknown, name: string): boolean {
  return Array.isArray(assets) && assets.some((asset: unknown) => !!asset && typeof asset === 'object'
    && 'name' in asset && asset.name === name && 'state' in asset && asset.state === 'uploaded'
    && 'size' in asset && typeof asset.size === 'number' && asset.size > 0)
}

export async function findReleaseInstaller(
  request: (url: string, init: RequestInit) => Promise<Response>,
  current: string,
  channel: UpdateChannel,
  assetName: string,
  signal: AbortSignal,
): Promise<{ state: 'latest' | 'no-release' } | { state: 'available'; installer: ReleaseInstaller }> {
  const running = releaseVersion(current)
  if (!running) throw new Error('Unrecognized release version')
  let bestVersion = running
  let best: ReleaseInstaller | undefined
  let hasRelease = false
  for (let page = 1; ; page++) {
    const response = await request(`${releasesApi}?per_page=100&page=${page}`, {
      signal, credentials: 'omit', redirect: 'error',
      headers: { Accept: 'application/vnd.github+json' },
    })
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
      if (!isNewer(parts, bestVersion)) continue
      bestVersion = parts
      best = { version, beta, url: `${projectRepository}/releases/download/v${version}/${assetName}` }
    }
    if (releases.length < 100) break
  }
  if (best) return { state: 'available', installer: best }
  return { state: hasRelease ? 'latest' : 'no-release' }
}
