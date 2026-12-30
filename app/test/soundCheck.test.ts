import { EventEmitter } from 'node:events'
import { existsSync } from 'node:fs'
import { expect, it, vi } from 'vitest'
import { soundCheck } from '../src/main/soundCheck'
import type { Capture, CaptureOpts } from '../src/main/capture'

function fixture(onStart: (events: EventEmitter) => void) {
  const stop = vi.fn(async () => {})
  const start = vi.fn((_dir: string, _o?: CaptureOpts) => {
    const input = Object.assign(new EventEmitter(), { stop })
    queueMicrotask(() => onStart(input))
    return input as unknown as Capture
  })
  return { start, stop }
}

it('uses the chosen window and excludes a disabled mic from the meter and preview', async () => {
  const { start, stop } = fixture(input => {
    input.emit('level', { me: 1, them: 0.75 })
    input.emit('pcm', 'me', 0, new Float32Array([1]))
    input.emit('pcm', 'them', 10, new Float32Array([0.75]))
  })
  const level = vi.fn()
  const result = await soundCheck({ system: '123:456', microphone: false }, null, new AbortController().signal, level, start, 5)
  expect(start.mock.calls[0][1]).toMatchObject({ systemAudio: '123:456', micMuted: true })
  expect(level).toHaveBeenCalledWith({ me: 0, them: 0.75 })
  expect(result.me).toBeNull()
  expect(Buffer.from(result.them!).toString('ascii', 0, 4)).toBe('RIFF')
  expect(stop).toHaveBeenCalledOnce()
  expect(existsSync(start.mock.calls[0][0])).toBe(false)
})
it('does not offer silence or a failed channel for playback', async () => {
  const { start } = fixture(input => {
    input.emit('pcm', 'me', 0, new Float32Array(128))
    input.emit('pcm', 'them', 0, new Float32Array([1]))
    input.emit('warn', 'app-audio-unavailable')
  })
  expect(await soundCheck({ microphone: true }, 'chosen mic', new AbortController().signal, vi.fn(), start, 5))
    .toEqual({ me: null, them: null })
})
it('cancels a test immediately and deletes its captured audio', async () => {
  const controller = new AbortController()
  const { start, stop } = fixture(() => controller.abort())
  await expect(soundCheck({ microphone: true, system: 'off' }, 'device', controller.signal, vi.fn(), start)).rejects.toMatchObject({ name: 'AbortError' })
  expect(stop).toHaveBeenCalledOnce()
  expect(existsSync(start.mock.calls[0][0])).toBe(false)
})
