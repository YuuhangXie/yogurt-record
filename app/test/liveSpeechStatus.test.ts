import { EventEmitter } from 'node:events'
import { afterEach, expect, it, vi } from 'vitest'
import { hookExternalLive } from '../src/main/modelProviders/liveCapture'
import { ProviderError } from '../src/main/modelProviders/preferences'

const hooks = vi.hoisted(() => ({ capture: vi.fn(), event: vi.fn(), stop: vi.fn(), open: vi.fn() }))
vi.mock('../src/main/capture', () => ({
  currentMicState: () => 'on', recordingPaused: () => false,
  onCaptureStart: hooks.capture, onRecordingEvent: hooks.event,
}))
vi.mock('../src/main/meeting', () => ({ onMeetingStop: hooks.stop }))
vi.mock('../src/main/modelProviders/realtime', () => ({ openRealtime: hooks.open }))
afterEach(() => { vi.clearAllMocks(); vi.useRealTimers() })

it('shows retry and credential problems per active track, and ignores delayed events from retired sockets', async () => {
  vi.useFakeTimers()
  const streams: { ready(): void; fail(e: Error): void }[] = []
  hooks.open.mockImplementation((_model, _line, _connect, ready) => {
    const done = new Promise<void>((_, fail) => streams.push({ ready, fail }))
    return { done, push: vi.fn(), finish: vi.fn() }
  })
  const statusChanged = vi.fn()
  const { status, preview } = hookExternalLive(() => ({ model: 'short', liveModel: 'live', endpoint: 'https://example.org' }), vi.fn(), statusChanged)
  const capture = new EventEmitter()
  hooks.capture.mock.calls[0][0](capture, 'note')
  const send = (track: string) => capture.emit('pcm', track, 0, new Float32Array(32))
  send('them')
  expect(status('note')).toBe('connecting')
  streams[0].ready()
  expect(status('note')).toBe('ready')
  streams[0].fail(new ProviderError('unreachable'))
  await vi.advanceTimersByTimeAsync(50)
  expect(status('note')).toBe('retrying')
  send('them')
  expect(streams).toHaveLength(1)
  await vi.advanceTimersByTimeAsync(5000)
  send('them')
  streams[0].ready()
  expect(status('note')).toBe('retrying')
  streams[1].ready()
  send('me')
  streams[2].fail(new ProviderError('authentication'))
  await vi.advanceTimersByTimeAsync(10000)
  send('me')
  expect(streams).toHaveLength(3)
  expect(status('note')).toBe('configuration')
  capture.emit('mic-boundary', { muted: true })
  expect(status('note')).toBe('ready')
  hooks.stop.mock.calls[0][0]({ id: 'note' })
  expect(preview('note')).toBeUndefined()
  expect(status('note')).toBeUndefined()
  expect(statusChanged).toHaveBeenCalled()
})
