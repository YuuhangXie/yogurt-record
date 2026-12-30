import { EventEmitter } from 'node:events'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createHash, sign } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import type { UpdateStatus } from '../src/shared/types'
import { confirmWindowsRelease, findReleaseInstaller, installerAsset } from '../src/main/updateReleases'
import { projectRepository } from '../src/shared/project'

const signing = await vi.hoisted(async () => (await import('node:crypto')).generateKeyPairSync('ed25519'))
vi.mock('../src/main/release-public-key.json', () => ({
  publicKey: signing.publicKey.export({ type: 'spki', format: 'der' }).toString('base64'),
}))

const handlers = new Map<string, (...args: unknown[]) => unknown>()
const request = vi.fn<(url: string, init: RequestInit) => Promise<Response>>()
const openPath = vi.fn(async (_path: string) => '')
const electronApp = Object.assign(new EventEmitter(), { getVersion: () => '0.4.0-beta.4', quit: vi.fn() })
const spawnInstaller = vi.fn(() => ({ on() {}, unref() {} }))
const native = Object.assign(new EventEmitter(), { checkForUpdates: vi.fn(async () => null) })
vi.mock('electron-updater', () => ({ default: { autoUpdater: native } }))
vi.mock('node:child_process', () => ({ spawn: spawnInstaller }))
vi.mock('electron', () => ({
  app: electronApp,
  BrowserWindow: { getAllWindows: () => [] },
  ipcMain: { handle: (name: string, fn: (...args: unknown[]) => unknown) => handlers.set(name, fn) },
  net: { fetch: request },
  shell: { openPath },
}))

const asset = 'Yogurt-mac-arm64.dmg'
const installerContents = Buffer.from('local test installer')
const sha256 = createHash('sha256').update(installerContents).digest('hex')
const size = installerContents.length
function release(version: string, patch = {}) {
  return {
    tag_name: `v${version}`, draft: false, prerelease: version.includes('-beta.'),
    assets: [{ name: asset, state: 'uploaded', size, digest: `sha256:${sha256}`, browser_download_url: 'https://example.org/untrusted' }],
    ...patch,
  }
}

afterEach(() => {
  request.mockReset()
  openPath.mockClear()
  electronApp.quit.mockClear()
  spawnInstaller.mockClear()
})

it('filters by channel, ignores incomplete releases and ranks version numbers', async () => {
  request.mockImplementation(async () => Response.json([
    release('0.5.0-beta.10'), release('0.5.0-beta.9'), release('0.4.0'),
    release('0.6.0', { draft: true }), release('0.7.0', { assets: [] }), release('0.8.0', { prerelease: true }),
  ]))
  const signal = new AbortController().signal
  expect(await findReleaseInstaller(request, '0.4.0-beta.4', 'stable', asset, signal)).toMatchObject({
    state: 'available', installer: { version: '0.4.0', beta: false },
  })
  expect(await findReleaseInstaller(request, '0.4.0', 'beta', asset, signal)).toEqual({
    state: 'available', installer: { version: '0.5.0-beta.10', beta: true, url: `https://github.com/YuuhangXie/yogurt-record/releases/download/v0.5.0-beta.10/${asset}`, sha256, size },
  })
  expect(await findReleaseInstaller(request, '0.5.0-beta.10', 'stable', asset, signal)).toEqual({ state: 'latest' })
  expect(await findReleaseInstaller(request, '0.5.0', 'beta', asset, signal)).toEqual({ state: 'latest' })
  expect(installerAsset('win32', 'x64')).toBe('Yogurt-windows-x64.exe')
  expect(installerAsset('darwin', 'x64')).toBeUndefined()
})

it('finds a stable release after a page of betas and distinguishes empty feeds from errors', async () => {
  const signal = new AbortController().signal
  request.mockResolvedValueOnce(Response.json(Array.from({ length: 100 }, (_, i) => release(`0.5.0-beta.${i + 1}`))))
  request.mockResolvedValueOnce(Response.json([release('0.4.0')]))
  expect(await findReleaseInstaller(request, '0.4.0-beta.4', 'stable', asset, signal)).toMatchObject({ state: 'available' })
  expect(request.mock.calls[1][0]).toContain('page=2')
  request.mockResolvedValueOnce(Response.json([release('0.5.0-beta.1')]))
  expect(await findReleaseInstaller(request, '0.4.0-beta.4', 'stable', asset, signal)).toEqual({ state: 'no-release' })
  request.mockResolvedValueOnce(new Response(null, { status: 500 }))
  await expect(findReleaseInstaller(request, '0.4.0-beta.4', 'stable', asset, signal)).rejects.toThrow('HTTP 500')
})

it('uses the public release pages when the API is rate limited and ignores a tag with no published installer', async () => {
  const releases = 'https://github.com/YuuhangXie/yogurt-record/releases'
  request.mockImplementation(async (url) => {
    if (url.startsWith('https://api.github.com/')) return new Response(null, { status: 403 })
    if (url === `${releases}/latest`) return Response.json({ tag_name: 'v0.4.0' })
    if (url === `${releases}.atom`) return new Response(`<feed>
      <entry><id>tag:github.com,2008:Repository/1/v0.6.0-beta.1</id></entry>
      <entry><id>tag:github.com,2008:Repository/1/v0.5.0-beta.2</id></entry>
    </feed>`)
    if (url.includes('/v0.6.0-beta.1/')) return new Response(null, { status: 404 })
    if (url.endsWith('/SHA256SUMS.txt')) return new Response(`${sha256}  ${asset}\n`)
    return new Response(null, { headers: { 'content-disposition': 'attachment; filename installer', 'content-length': '200' } })
  })
  const signal = new AbortController().signal
  expect(await findReleaseInstaller(request, '0.4.0-beta.4', 'beta', asset, signal)).toEqual({
    state: 'available', installer: { version: '0.5.0-beta.2', beta: true, url: `${releases}/download/v0.5.0-beta.2/${asset}`, sha256, size: 200 },
  })
  expect(await findReleaseInstaller(request, '0.4.0-beta.4', 'stable', asset, signal)).toMatchObject({
    state: 'available', installer: { version: '0.4.0', beta: false },
  })
  expect(request.mock.calls.filter(([url]) => url.endsWith('.atom'))).toHaveLength(1)
  expect(request).toHaveBeenCalledWith(`${releases}/download/v0.6.0-beta.1/${asset}`, expect.objectContaining({ method: 'HEAD' }))
})

it('persists the channel, drops stale beta results and allows manual checks with automatic checks off', async () => {
  vi.useFakeTimers()
  const dir = mkdtempSync(join(tmpdir(), 'yogurt-channels-'))
  const { hookUpdates } = await import('../src/main/updates')
  try {
    const options = { file: join(dir, 'settings.json'), available: true, native: false, asset, recording: () => false }
    await hookUpdates(options)
    const status = () => handlers.get('updates:status')!() as UpdateStatus
    const setChannel = (channel: string) => handlers.get('updates:set-channel')!({}, channel)
    expect(status().channel).toBe('beta')
    let finishBeta!: (response: Response) => void
    request.mockImplementationOnce(() => new Promise(resolve => { finishBeta = resolve }))
    handlers.get('updates:check')!()
    request.mockResolvedValueOnce(Response.json([release('0.5.0-beta.1')]))
    setChannel('stable')
    await vi.advanceTimersByTimeAsync(1)
    expect(status()).toMatchObject({ channel: 'stable', state: 'no-release', next: undefined })
    expect(request.mock.calls[0][1].signal?.aborted).toBe(true)
    finishBeta(Response.json([release('0.5.0-beta.1')]))
    await vi.advanceTimersByTimeAsync(1)
    expect(status()).toMatchObject({ channel: 'stable', state: 'no-release' })
    expect(await handlers.get('updates:download')!()).toBe(false)

    handlers.get('updates:set')!({}, false)
    await hookUpdates(options)
    expect(status()).toMatchObject({ channel: 'stable', on: false })
    request.mockResolvedValueOnce(Response.json([release('0.4.0')]))
    handlers.get('updates:check')!()
    await vi.advanceTimersByTimeAsync(1)
    expect(status()).toMatchObject({ state: 'available', next: '0.4.0' })
    request.mockResolvedValueOnce(new Response(installerContents, { headers: { 'Content-Length': String(size) } }))
    expect(await handlers.get('updates:download')!()).toBe(true)
    expect(status()).toMatchObject({ state: 'ready', install: 'open' })
    expect(openPath).not.toHaveBeenCalled()
    expect(await handlers.get('updates:restart')!()).toBe(true)
    const localFile = openPath.mock.calls[0][0]
    expect(readFileSync(localFile)).toEqual(installerContents)
    writeFileSync(localFile, 'modified update')
    expect(await handlers.get('updates:restart')!()).toBe(false)
    expect(openPath).toHaveBeenCalledOnce()
    expect(status()).toMatchObject({ state: 'available', downloadFailed: true })
  } finally {
    vi.clearAllTimers()
    vi.useRealTimers()
    rmSync(dir, { recursive: true, force: true })
  }
})

it('uses the signed updater only for stable releases and still offers the installer if the native feed fails', async () => {
  vi.useFakeTimers()
  const dir = mkdtempSync(join(tmpdir(), 'yogurt-signed-updates-'))
  const { hookUpdates } = await import('../src/main/updates')
  const { saveSettings } = await import('../src/main/settings')
  try {
    const file = join(dir, 'settings.json')
    saveSettings(file, { updateChannel: 'beta' })
    await hookUpdates({ file, available: true, native: true, asset, recording: () => false })
    const status = () => handlers.get('updates:status')!() as UpdateStatus
    const releases = () => Response.json([release('0.5.0-beta.1'), release('0.4.0')])
    request.mockResolvedValueOnce(releases())
    request.mockResolvedValueOnce(new Response(installerContents, { headers: { 'Content-Length': String(size) } }))
    handlers.get('updates:check')!()
    await vi.waitFor(() => expect(status()).toMatchObject({ state: 'ready', next: '0.5.0-beta.1' }))
    expect(native.checkForUpdates).not.toHaveBeenCalled()

    request.mockResolvedValueOnce(releases())
    handlers.get('updates:set-channel')!({}, 'stable')
    await vi.advanceTimersByTimeAsync(1)
    expect(native.checkForUpdates).toHaveBeenCalledOnce()
    expect(native).toMatchObject({ allowPrerelease: false, allowDowngrade: false })
    expect(status()).toMatchObject({ state: 'available', next: '0.4.0' })
  } finally {
    native.removeAllListeners()
    vi.clearAllTimers()
    vi.useRealTimers()
    rmSync(dir, { recursive: true, force: true })
  }
})

function windowsManifest(version: string) {
  const payload = JSON.stringify({ repository: projectRepository, version, assets: [{ name: 'Yogurt-windows-x64.exe', size, sha256 }] })
  return { payload, signature: sign(null, Buffer.from(payload), signing.privateKey).toString('base64') }
}

it('requires matching signed metadata before a direct Windows download', async () => {
  const name = 'Yogurt-windows-x64.exe'
  const installer = { version: '0.4.0', beta: false, sha256, size, url: 'unused' }
  const signal = new AbortController().signal
  const confirm = (patch = {}) => confirmWindowsRelease(request, { ...installer, ...patch }, name, signal)
  request.mockResolvedValueOnce(new Response(null, { status: 404 }))
  await expect(confirm()).rejects.toThrow('404')
  const manifest = windowsManifest(installer.version)
  request.mockResolvedValueOnce(Response.json({ ...manifest, payload: manifest.payload + ' ' }))
  await expect(confirm()).rejects.toThrow('signature')
  request.mockImplementation(async () => Response.json(manifest))
  for (const patch of [{ size: size + 1 }, { sha256: '0'.repeat(64) }, { version: '0.5.0' }]) {
    await expect(confirm(patch)).rejects.toThrow('signed release')
  }
  await confirm()
  expect(request).toHaveBeenLastCalledWith(`${projectRepository}/releases/download/v0.4.0/update-manifest.json`, expect.anything())
  request.mockClear()
  await confirm({ mirror: true })
  expect(request).not.toHaveBeenCalled()
})

it('automatically downloads a Windows beta and runs the local NSIS installer after a requested quit', async () => {
  vi.useFakeTimers()
  const dir = mkdtempSync(join(tmpdir(), 'yogurt-windows-update-'))
  const { finishQuit, hookUpdates } = await import('../src/main/updates')
  let recording = true
  try {
    const windows = 'Yogurt-windows-x64.exe'
    await hookUpdates({ file: join(dir, 'settings.json'), available: true, native: false, asset: windows, recording: () => recording })
    request.mockResolvedValueOnce(Response.json([release('0.5.0-beta.1', { assets: [{ name: windows, state: 'uploaded', size, digest: `sha256:${sha256}` }] })]))
    request.mockResolvedValueOnce(Response.json(windowsManifest('0.5.0-beta.1')))
    request.mockResolvedValueOnce(new Response(installerContents, { headers: { 'Content-Length': String(size) } }))
    handlers.get('updates:check')!()
    const status = () => handlers.get('updates:status')!() as UpdateStatus
    await vi.waitFor(() => expect(status()).toMatchObject({ state: 'ready', install: 'restart' }))
    expect(await handlers.get('updates:restart')!()).toBe(false)
    expect(electronApp.quit).not.toHaveBeenCalled()
    recording = false
    expect(await handlers.get('updates:restart')!()).toBe(true)
    expect(electronApp.quit).toHaveBeenCalledOnce()
    finishQuit()
    expect(spawnInstaller).not.toHaveBeenCalled()
    electronApp.emit('will-quit')
    expect(spawnInstaller).toHaveBeenCalledWith(expect.stringMatching(/Yogurt-windows-x64\.exe$/), ['--updated', '/S', '--force-run'],
      expect.objectContaining({ detached: true }))
  } finally {
    electronApp.removeAllListeners()
    vi.clearAllTimers()
    vi.useRealTimers()
    rmSync(dir, { recursive: true, force: true })
  }
})
