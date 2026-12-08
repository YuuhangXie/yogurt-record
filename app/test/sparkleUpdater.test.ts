import { expect, it, vi } from 'vitest'
import { createSparkleUpdater } from '../src/main/sparkleUpdater'

const release = {
  version: '0.4.0-beta.12', beta: true, mirror: true, size: 1, sha256: '0'.repeat(64),
  url: 'https://mirror.example.org/record/v0.4.0-beta.12/Yogurt-mac-arm64.dmg',
}

function setup() {
  const requests: Array<{ url: string; notify(event: 'progress' | 'ready' | 'cancelled' | 'error', value: string | number): void }> = []
  const bridge = {
    start: vi.fn((url: string, _version: string, notify: (typeof requests)[number]['notify']) => {
      requests.push({ url, notify })
      return true
    }),
    cancel: vi.fn(),
    install: vi.fn(() => true),
  }
  return { requests, bridge, updater: createSparkleUpdater(bridge) }
}

it('falls back to the signed GitHub feed and waits for an explicit install', async () => {
  const { requests, bridge, updater } = setup()
  const progress = vi.fn()
  const download = updater.download(release, new AbortController().signal, progress)
  await vi.waitFor(() => expect(requests).toHaveLength(1))
  expect(requests[0].url).toBe('https://mirror.example.org/record/v0.4.0-beta.12/sparkle.xml')
  requests[0].notify('progress', 30.8)
  requests[0].notify('error', 'mirror unavailable')
  await vi.waitFor(() => expect(requests).toHaveLength(2))
  expect(requests[1].url).toBe('https://github.com/YuuhangXie/yogurt-record/releases/download/v0.4.0-beta.12/sparkle-github.xml')
  requests[1].notify('ready', '')
  await download
  expect(progress.mock.calls).toEqual([[30], [0]])
  expect(bridge.install).not.toHaveBeenCalled()
  expect(updater.install()).toBe(true)
  expect(bridge.install).toHaveBeenCalledOnce()
})

it('cancels a download without trying another source when the user switches channels', async () => {
  const { requests, bridge, updater } = setup()
  const controller = new AbortController()
  const download = updater.download(release, controller.signal, vi.fn())
  const cancelled = expect(download).rejects.toMatchObject({ name: 'AbortError' })
  await vi.waitFor(() => expect(requests).toHaveLength(1))
  controller.abort()
  expect(bridge.cancel).toHaveBeenCalledOnce()
  requests[0].notify('cancelled', '')
  await cancelled
  expect(requests).toHaveLength(1)
})

it('waits for the native installer to discard a staged beta before starting a stable update', async () => {
  const { requests, bridge, updater } = setup()
  const signal = new AbortController().signal
  const beta = updater.download(release, signal, vi.fn())
  await vi.waitFor(() => expect(requests).toHaveLength(1))
  requests[0].notify('ready', '')
  await beta
  const discarded = updater.cancel()
  const stable = updater.download({ ...release, version: '0.4.0', beta: false, mirror: false }, signal, vi.fn())
  await Promise.resolve()
  expect(bridge.cancel).toHaveBeenCalledOnce()
  expect(requests).toHaveLength(1)
  requests[0].notify('cancelled', '')
  await discarded
  await vi.waitFor(() => expect(requests).toHaveLength(2))
  expect(requests[1].url).toContain('/v0.4.0/sparkle-github.xml')
  requests[1].notify('ready', '')
  await stable
})
