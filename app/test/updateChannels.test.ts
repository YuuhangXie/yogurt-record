import { EventEmitter } from 'node:events'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import type { UpdateStatus } from '../src/shared/types'
import { findReleaseInstaller, installerAsset } from '../src/main/updateReleases'

const handlers = new Map<string, (...args: unknown[]) => unknown>()
const request = vi.fn<(url: string, init: RequestInit) => Promise<Response>>()
const openExternal = vi.fn(async (_url: string) => {})
const native = Object.assign(new EventEmitter(), { checkForUpdates: vi.fn(async () => null) })
vi.mock('electron-updater', () => ({ default: { autoUpdater: native } }))
vi.mock('electron', () => ({
  app: { getVersion: () => '0.4.0-beta.4' },
  BrowserWindow: { getAllWindows: () => [] },
  ipcMain: { handle: (name: string, fn: (...args: unknown[]) => unknown) => handlers.set(name, fn) },
  net: { fetch: request },
  shell: { openExternal },
}))

const asset = 'Yogurt-mac-arm64.dmg'
function release(version: string, patch = {}) {
  return {
    tag_name: `v${version}`, draft: false, prerelease: version.includes('-beta.'),
    assets: [{ name: asset, state: 'uploaded', size: 100, browser_download_url: 'https://example.org/untrusted' }],
    ...patch,
  }
}

afterEach(() => {
  request.mockReset()
  openExternal.mockClear()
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
    state: 'available', installer: { version: '0.5.0-beta.10', beta: true, url: `https://github.com/YuuhangXie/yogurt-record/releases/download/v0.5.0-beta.10/${asset}` },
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
    return new Response(null, { headers: { 'content-disposition': 'attachment; filename installer', 'content-length': '200' } })
  })
  const signal = new AbortController().signal
  expect(await findReleaseInstaller(request, '0.4.0-beta.4', 'beta', asset, signal)).toEqual({
    state: 'available', installer: { version: '0.5.0-beta.2', beta: true, url: `${releases}/download/v0.5.0-beta.2/${asset}` },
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
    expect(await handlers.get('updates:download')!()).toBe(true)
    expect(openExternal).toHaveBeenCalledWith(`https://github.com/YuuhangXie/yogurt-record/releases/download/v0.4.0/${asset}`)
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
    handlers.get('updates:check')!()
    await vi.advanceTimersByTimeAsync(1)
    expect(status()).toMatchObject({ state: 'available', next: '0.5.0-beta.1' })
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
