import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { modelPreferences } from '../src/main/modelProviders/preferences'
import { externalSummary } from '../src/main/modelProviders/summary'
import { externalTranscript } from '../src/main/modelProviders/transcription'
import { createSavedTranscriptions } from '../src/main/savedTranscription'
import { transcriptionTimingSetting, loadSettings } from '../src/main/settings'
import { openStore } from '../src/main/store'

afterEach(() => vi.unstubAllGlobals())

const endpoint = 'https://workspace.example.com'
const model = { endpoint, model: 'qwen-audio-3.1-asr-flash', apiKey: 'example-secret' }

it('starts both tasks locally and restores the saved external choice without exposing its key', () => {
  const dir = mkdtempSync(join(tmpdir(), 'yogurt-models-'))
  try {
    const file = join(dir, 'settings.json')
    const secrets = { seal: (key: string) => Buffer.from(key).toString('base64'), open: (value: string) => Buffer.from(value, 'base64').toString() }
    const prefs = modelPreferences(file, secrets)
    expect(prefs.get()).toMatchObject({ transcription: { mode: 'local' }, summary: { mode: 'local' } })
    expect(prefs.external('transcription')).toBeUndefined()
    expect(transcriptionTimingSetting(loadSettings(file))).toBe('live')
    prefs.save('transcription', { ...model, mode: 'external' })
    const reopened = modelPreferences(file, secrets)
    expect(reopened.external('transcription')).toEqual(model)
    expect(reopened.get()).toMatchObject({ transcription: { mode: 'external', hasKey: true }, summary: { mode: 'local', hasKey: false } })
    expect(JSON.stringify(reopened.get())).not.toContain(model.apiKey)
    expect(readFileSync(file, 'utf8')).not.toContain(model.apiKey)
    expect(transcriptionTimingSetting(loadSettings(file))).toBe('after-call')
    expect(() => reopened.save('transcription', { ...model, endpoint: 'https://user:pass@workspace.example.com', mode: 'external' })).toThrow()
    reopened.save('transcription', { ...model, mode: 'local' })
    expect(reopened.external('transcription')).toBeUndefined()
    expect(transcriptionTimingSetting(loadSettings(file))).toBe('live')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

it('uses the chosen summary endpoint and propagates an API failure', async () => {
  const send = vi.fn<typeof fetch>().mockImplementation(async () => Response.json({ choices: [{ message: { content: '已同步 roadmap。' } }] }))
  const onToken = vi.fn()
  const summary = externalSummary({ ...model, endpoint: endpoint + '/v1' }, undefined, send)
  await expect(summary.chat('请用中文总结。', onToken)).resolves.toBe('已同步 roadmap。')
  expect(onToken).toHaveBeenCalledWith('已同步 roadmap。')
  expect(send).toHaveBeenCalledWith(endpoint + '/v1/chat/completions', expect.objectContaining({ redirect: 'error', headers: expect.objectContaining({ Authorization: 'Bearer example-secret' }) }))
  send.mockImplementation(async () => new Response(null, { status: 401 }))
  await expect(summary.chat('请重试。', onToken)).rejects.toMatchObject({ reason: 'authentication' })
  expect(onToken).toHaveBeenCalledTimes(1)
})

it('keeps Qwen speaker groups stable across windows when IDs change', async () => {
  const turn = (speaker_id: number, begin_time: number, end_time: number, text: string) => ({ speaker_id, begin_time, end_time, text })
  const reply = (sentences: ReturnType<typeof turn>[]) => Response.json({ output: { text: sentences.map(s => s.text).join(' '), sentences } })
  const send = vi.fn<typeof fetch>()
    .mockImplementationOnce(async () => reply([turn(10, 228_000, 232_000, '我们看下 roadmap。'), turn(20, 233_000, 237_000, '我来更新。')]))
    .mockImplementationOnce(async () => reply([turn(2, 0, 4000, '我们看下 roadmap。'), turn(1, 5000, 9000, '我来更新。'), turn(2, 12_500, 13_000, '好。'), turn(1, 13_700, 14_000, '明白。')]))
  vi.stubGlobal('fetch', send)
  const audio = (async function* () { yield new Float32Array(16_000 * 243).fill(0.02) })()
  const result = await externalTranscript('meeting', { them: audio }, model)
  expect(result.map(s => [s.startMs, s.speaker, s.text])).toEqual([
    [228_000, 'Speaker 1', '我们看下 roadmap。'],
    [233_000, 'Speaker 2', '我来更新。'],
    [240_500, 'Speaker 1', '好。'],
    [241_700, 'Speaker 2', '明白。'],
  ])
  expect(send).toHaveBeenCalledTimes(2)
})

it('publishes Qwen SSE sentences before the stream finishes without duplicating the final transcript', async () => {
  let finish: (() => void) | undefined
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const encode = (text: string) => new TextEncoder().encode(text)
      const sentence = { sentence_id: 1, begin_time: 300, end_time: 1500, speaker_id: 1, sentence_end: true, text: '开始 review。' }
      const first = `data: ${JSON.stringify({ output: { text: sentence.text, sentences: [sentence] } })}\r\n\r\n`
      const bytes = encode(first)
      controller.enqueue(bytes.slice(0, -3))
      controller.enqueue(bytes.slice(-3))
      finish = () => {
        const second = { ...sentence, sentence_id: 2, speaker_id: 2, begin_time: 1550, end_time: 2200, text: '收到。' }
        controller.enqueue(encode(`data: ${JSON.stringify({ output: { text: sentence.text + second.text, sentences: [sentence, second] } })}\n\n`))
        controller.close()
      }
    },
  })
  const send = vi.fn<typeof fetch>().mockImplementation(async () => new Response(stream, { headers: { 'Content-Type': 'text/event-stream' } }))
  vi.stubGlobal('fetch', send)
  const preview = vi.fn()
  const audio = (async function* () { yield new Float32Array(16_000 * 3).fill(0.02) })()
  const work = externalTranscript('meeting', { them: audio }, model, undefined, preview)
  try {
    await vi.waitFor(() => expect(preview).toHaveBeenCalledWith([expect.objectContaining({ text: '开始 review。', speaker: 'Speaker 1' })]))
  } finally { finish?.() }
  await expect(work).resolves.toMatchObject([{ text: '开始 review。', speaker: 'Speaker 1' }, { text: '收到。', speaker: 'Speaker 2' }])
  expect(send).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({ headers: expect.objectContaining({ 'X-DashScope-SSE': 'enable' }) }))
})

it('hides remote speech leaking onto the microphone while retaining the original timed lines', async () => {
  const sampleRate = 16_000
  const callAudio = Float32Array.from({ length: 24 * sampleRate }, (_, i) =>
    0.25 * Math.sin(i / 7) * (i % 8000 < 4800 ? 1 : 0.02))
  const micAudio = callAudio.map((_sample, i) => 0.3 * (callAudio[i - 960] ?? 0))
  const audio = async function* (samples: Float32Array) { yield samples }
  const text = '我会发最新版 roadmap 给项目组。'
  const send = vi.fn<typeof fetch>()
    .mockImplementationOnce(async () => Response.json({ output: { text, sentences: [{ begin_time: 4000, end_time: 6700, speaker_id: 1, text }] } }))
    .mockImplementationOnce(async () => Response.json({ output: { text, sentence: { begin_time: 4060, end_time: 6760, text } } }))
  vi.stubGlobal('fetch', send)
  const result = await externalTranscript('meeting', { me: audio(micAudio), them: audio(callAudio) }, model)
  expect(result).toMatchObject([
    { track: 'them', speaker: 'Speaker 1', text },
    { track: 'me', speaker: 'me', text, hidden: true, echoConfident: true },
  ])
})

it('keeps the old transcript on an external error and retries with the newly chosen local provider', async () => {
  const store = openStore(':memory:')
  try {
    const meeting = store.createMeeting({ title: 'Review', startedAt: 1, endedAt: 2000, eventId: null, app: null, attendees: [], state: 'done' })
    const line = { meetingId: meeting.id, track: 'them' as const, startMs: 0, endMs: 1000, text: '原稿', speaker: 'Speaker 1' }
    store.addSegments([line])
    let external = true
    const jobs = createSavedTranscriptions({
      store, ready: () => true, recording: () => false, external: () => external,
      tracks: async () => ({ them: (async function* () { yield new Float32Array(1) })() }), changed: () => {}, summarize: () => {},
      transcribe: async (_id, _tracks, options) => {
        options.save?.([{ ...line, text: options.external ? 'Incomplete result' : '本地结果' }])
        return !options.external
      },
    })
    await jobs.start(meeting.id, true)
    await vi.waitFor(() => expect(store.meeting(meeting.id)?.transcriptionState).toBe('error'))
    expect(store.segments(meeting.id)[0].text).toBe('原稿')
    expect(store.transcriptionDraft(meeting.id)).toEqual([])
    external = false
    await jobs.start(meeting.id)
    await vi.waitFor(() => expect(store.meeting(meeting.id)?.transcriptionState).toBe('done'))
    expect(store.segments(meeting.id)[0].text).toBe('本地结果')
  } finally {
    store.close()
  }
})
