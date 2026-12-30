import { spawn } from 'node:child_process'
import { readdir, rm, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { downloadDeps, ensureFile, type Progress } from './downloader'
import type { Fetch } from './proxyFetch'
import { confirmWindowsRelease, normalizeUpdateMirror, officialInstallerUrl, type ReleaseInstaller } from './updateReleases'

export async function downloadInstaller(o: { installer: ReleaseInstaller; asset: string; root: string; mirror?: string;
  fetch: Fetch; signal: AbortSignal; progress(p: Progress): void }): Promise<string> {
  const { installer, asset, root, signal } = o
  await confirmWindowsRelease(o.fetch, installer, asset, signal)
  const folder = `v${installer.version}-${installer.sha256}`
  const direct = officialInstallerUrl(installer.version, asset)
  const mirror = o.mirror && new URL(`v${installer.version}/${asset}`, normalizeUpdateMirror(o.mirror)).href
  const sources = [...new Set([installer.url, direct, mirror].filter((url): url is string => !!url))]
  const path = await ensureFile({ url: installer.url, sha256: installer.sha256, sizeGB: installer.size / 1e9,
    dir: join(root, folder), fileName: asset, signal, onProgress: o.progress, verifyExisting: true, headroomGB: 0.5 }, downloadDeps(o.fetch, () => sources))
  if ((await stat(path)).size !== installer.size) throw new Error('Installer size differs from the release')
  // This directory belongs to the update cache. Remove old downloads after the current one is ready.
  for (const entry of await readdir(root, { withFileTypes: true }).catch(() => [])) {
    if (entry.isDirectory() && entry.name !== folder && /^v\d+\.\d+\.\d+(?:-beta\.\d+)?-[0-9a-f]{64}$/.test(entry.name)) {
      await rm(join(root, entry.name), { recursive: true, force: true }).catch(() => {})
    }
  }
  return path
}

export async function verifyInstaller(path: string, installer: ReleaseInstaller): Promise<boolean> {
  try { return (await stat(path)).size === installer.size && await downloadDeps().hashFile(path) === installer.sha256 }
  catch { return false }
}

/** NSIS updates the existing per-user installation and then starts the newly installed application. */
export function launchWindowsUpdate(path: string) {
  const child = spawn(path, ['--updated', '/S', '--force-run'], { detached: true, stdio: 'ignore', windowsHide: true })
  child.on('error', error => console.warn('Could not start the update installer', error.message))
  child.unref()
}
