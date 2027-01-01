import { expect, it, vi } from 'vitest'
import { createImportPreview } from '../src/main/asr/importPreview'
import { AUDIO_SPEAKER } from '../src/shared/audioUpload'
import { withoutFillers } from '../src/shared/transcriptFillers'
import type { Chunk } from '../src/main/asr/chunker'

const speech = (seconds = 1) => Float32Array.from({ length: 16000 * seconds }, (_, i) => Math.sin(i / 15) * .1)
const silence = () => new Float32Array(32000)
const decode = async ({ track, startMs }: Chunk) => [{ track, startMs, endMs: startMs + 750, text: '本地预览' }]

it('publishes before preparation finishes, resumes at the exact sample, and closes the reader', async () => {
  const changed = vi.fn(), close = vi.fn()
  const preview = createImportPreview('m', () => ({ read: decode, close }), changed)
  for (let i = 0; i < 150; ++i) { preview.push(silence()); await Promise.resolve(); await Promise.resolve() }
  preview.push(speech())
  preview.push(silence())
  await vi.waitFor(() => expect(changed).toHaveBeenCalledTimes(1))
  expect(preview.lines[0]).toMatchObject({ meetingId: 'm', speaker: AUDIO_SPEAKER, localPreview: true, text: '本地预览' })
  preview.ready(async function* (from) {
    expect(from).toBe(303 * 16000)
    yield speech()
    yield silence()
  })
  await preview.finished
  expect(preview.lines).toHaveLength(2)
  expect(preview.lines[1].startMs).toBeGreaterThan(302000)
  expect(close).toHaveBeenCalledOnce()
})

it('stops on handoff to the authoritative result even when local recognition is still in flight', async () => {
  let release!: () => void
  const gate = new Promise<void>(resolve => { release = resolve })
  const read = vi.fn(async (c: Chunk) => { await gate; return decode(c) })
  const changed = vi.fn(), close = vi.fn()
  const preview = createImportPreview('m', () => ({ read, close }), changed)
  preview.ready(async function* () { yield speech(); yield silence() })
  await vi.waitFor(() => expect(read).toHaveBeenCalledOnce())
  preview.stop()
  release()
  await preview.finished
  expect(close).toHaveBeenCalledOnce()
  expect(changed).not.toHaveBeenCalled()
  expect(preview.lines).toEqual([])
})

it('keeps a failed optional preview out of the saved transcription path', async () => {
  const preview = createImportPreview('m', () => { throw new Error('missing') }, vi.fn())
  preview.ready(async function* () { yield speech(); yield silence() })
  await expect(preview.finished).resolves.toBeUndefined()
  expect(preview.lines).toEqual([])
})

it.each([
  ['呃，我们核对金额，嗯，周五发布。', '我们核对金额，周五发布。'],
  ['额，那先看一下 API。', '那先看一下 API。'],
  ['我们呃先听一下。', '我们先听一下。'],
  ['嗯。', '嗯。'], ['嗯嗯？', '嗯嗯？'], ['嗯，对。', '嗯，对。'], ['嗯，好的。', '嗯，好的。'],
  ['金额，限额，余额，份额，额外和额度。', '金额，限额，余额，份额，额外和额度。'],
  ['“嗯，知道了”是他的原话。', '“嗯，知道了”是他的原话。'],
  ['呃逆和打呃。', '呃逆和打呃。'],
])('reduces Chinese fillers conservatively in %s', (raw, expected) => {
  expect(withoutFillers(raw)).toBe(expected)
})
