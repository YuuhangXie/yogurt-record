import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it, vi } from 'vitest'
import { modelPreferences } from '../src/main/modelProviders/preferences'
import { externalSummary } from '../src/main/modelProviders/summary'
import { externalTranscript } from '../src/main/modelProviders/transcription'
import { createSavedTranscriptions } from '../src/main/savedTranscription'
import { transcriptionTimingSetting, loadSettings, updateSettings } from '../src/main/settings'
import { openStore } from '../src/main/store'
import { withoutTranscriptCopies } from '../src/shared/transcriptCopies'

afterEach(() => vi.unstubAllGlobals())

const endpoint = 'https://workspace.example.com'
const model = { endpoint, model: 'qwen-audio-3.1-asr-flash', apiKey: 'example-secret' }

it('starts all tasks locally and restores the saved external choice without exposing its key', () => {
  const dir = mkdtempSync(join(tmpdir(), 'yogurt-models-'))
  try {
    const file = join(dir, 'settings.json')
    const prefs = modelPreferences(file)
    expect(prefs.get()).toMatchObject({ transcription: { mode: 'local' }, summary: { mode: 'local' } })
    expect(prefs.external('transcription')).toBeUndefined()
    expect(prefs.get().ask.mode).toBe('local')
    expect(prefs.external('ask')).toBeUndefined()
    expect(transcriptionTimingSetting(loadSettings(file))).toBe('live')
    prefs.save('transcription', { ...model, mode: 'external' })
    const reopened = modelPreferences(file)
    expect(reopened.external('transcription')).toEqual(model)
    reopened.save('ask', { mode: 'external', endpoint: 'http://localhost:8100/v1', model: 'local-chat' })
    expect(reopened.external('ask')?.model).toBe('local-chat')
    expect(reopened.external('ask')?.apiKey).toBeUndefined()
    expect(reopened.external('summary')).toBeUndefined()
    reopened.save('ask', { ...reopened.get().ask, mode: 'local' })
    expect(reopened.external('ask')).toBeUndefined()
    expect(reopened.get()).toMatchObject({ transcription: { mode: 'external', hasKey: true }, summary: { mode: 'local', hasKey: false } })
    expect(JSON.stringify(reopened.get())).not.toContain(model.apiKey)
    expect(readFileSync(file, 'utf8')).not.toContain(model.apiKey)
    if (process.platform !== 'win32') expect(statSync(join(dir, 'credentials.key')).mode & 0o777).toBe(0o600)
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

it('keeps legacy credentials until a replacement is entered, and tests the new key without saving', () => {
  const dir = mkdtempSync(join(tmpdir(), 'yogurt-keychain-'))
  try {
    const file = join(dir, 'settings.json')
    const input = { mode: 'external' as const, endpoint, model: model.model }
    updateSettings(file, { modelProviders: { transcription: { ...input, sealedKey: 'legacy-ciphertext' } } })
    const prefs = modelPreferences(file)
    expect(prefs.get().transcription).toMatchObject({ ...input, hasKey: false, needsKey: true })
    expect(() => prefs.external('transcription')).toThrow(expect.objectContaining({ reason: 'api-key-required' }))
    expect(() => prefs.candidate('transcription', input)).toThrow(expect.objectContaining({ reason: 'api-key-required' }))
    expect(() => prefs.save('transcription', input)).toThrow(expect.objectContaining({ reason: 'api-key-required' }))
    expect(prefs.candidate('transcription', { ...input, apiKey: model.apiKey })).toEqual(model)
    expect(existsSync(join(dir, 'credentials.key'))).toBe(false)
    expect(loadSettings(file).modelProviders?.transcription?.sealedKey).toBe('legacy-ciphertext')
    prefs.save('transcription', { ...input, apiKey: model.apiKey })
    expect(modelPreferences(file).candidate('transcription', input)).toEqual(model)
    expect(prefs.get().transcription).not.toHaveProperty('needsKey')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})

it('keeps the microphone transcript when DashScope finds no words on the system track', async () => {
  const send = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ code: 'CLIENT_ERROR', message: 'ASR_RESPONSE_HAVE_NO_WORDS' }, { status: 400 }))
    .mockResolvedValueOnce(Response.json({ output: { sentence: { begin_time: 200, end_time: 900, text: '测试成功。' } } }))
  vi.stubGlobal('fetch', send)
  const audio = async function* (level: number) { yield new Float32Array(16_000).fill(level) }

  await expect(externalTranscript('meeting', { them: audio(0.0001), me: audio(0.02) }, model)).resolves.toMatchObject([
    { track: 'me', startMs: 200, endMs: 900, text: '测试成功。' },
  ])
  expect(send).toHaveBeenCalledTimes(2)
})

it('rejects other DashScope client errors', async () => {
  const send = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ code: 'CLIENT_ERROR', message: 'Invalid audio format' }, { status: 400 }))
  vi.stubGlobal('fetch', send)
  const audio = (async function* () { yield new Float32Array(16_000).fill(0.02) })()

  await expect(externalTranscript('meeting', { them: audio }, model)).rejects.toMatchObject({ reason: 'unsupported', status: 400 })
})

it('continues through a speechless middle chunk without changing later timestamps', async () => {
  const recognized = (text: string, begin_time: number) =>
    Response.json({ output: { sentence: { begin_time, end_time: begin_time + 350, text } } })
  const send = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(recognized('第一句。', 500))
    .mockResolvedValueOnce(Response.json({ code: 'CLIENT_ERROR', message: 'ASR_RESPONSE_HAVE_NO_WORDS' }, { status: 400 }))
    .mockResolvedValueOnce(recognized('继续转录。', 12_400))
  vi.stubGlobal('fetch', send)
  const audio = (async function* () {
    for (let s = 0; s < 350; s += 10) yield new Float32Array(160_000).fill(0.001)
  })()
  await expect(externalTranscript('meeting', { them: audio }, model)).resolves.toMatchObject([
    { startMs: 500, text: '第一句。' },
    { startMs: 348_400, text: '继续转录。' },
  ])
  expect(send).toHaveBeenCalledTimes(3)
})

it('keeps Qwen speaker groups stable across windows when IDs change', async () => {
  const turn = (speaker_id: number, begin_time: number, end_time: number, text: string) => ({ speaker_id, begin_time, end_time, text })
  const reply = (sentences: ReturnType<typeof turn>[]) => Response.json({ output: { text: sentences.map(s => s.text).join(' '), sentences } })
  const send = vi.fn<typeof fetch>()
    .mockImplementationOnce(async () => reply([turn(10, 168_000, 172_000, '我们看下 roadmap。'), turn(20, 173_000, 177_000, '我来更新。')]))
    .mockImplementationOnce(async () => reply([turn(2, 0, 4000, '我们看下 roadmap。'), turn(1, 5000, 9000, '我来更新。'), turn(2, 12_500, 13_000, '好。'), turn(1, 13_700, 14_000, '明白。')]))
  vi.stubGlobal('fetch', send)
  const audio = (async function* () { yield new Float32Array(16_000 * 183).fill(0.02) })()
  const result = await externalTranscript('meeting', { them: audio }, model)
  expect(result.map(s => [s.startMs, s.speaker, s.text])).toEqual([
    [168_000, 'Speaker 1', '我们看下 roadmap。'],
    [173_000, 'Speaker 2', '我来更新。'],
    [180_500, 'Speaker 1', '好。'],
    [181_700, 'Speaker 2', '明白。'],
  ])
  expect(send).toHaveBeenCalledTimes(2)
})

it('retries a rejected window in a seven-minute recording and keeps the shared speech and final tail', async () => {
  const reply = (speaker_id: number, turns: [number, number, string][]) => Response.json({ output: {
    sentences: turns.map(([begin_time, end_time, text]) => ({ begin_time, end_time, text, speaker_id })),
  } })
  const send = vi.fn<typeof fetch>()
    .mockImplementationOnce(async () => new Response(null, { status: 413 }))
    .mockImplementationOnce(async () => reply(7, [[79_000, 84_000, '第一段 review。']]))
    .mockImplementationOnce(async () => reply(8, [[1000, 6000, '第一段 review。'], [11_500, 14_000, '继续下一段。'], [90_000, 92_000, '测试。']]))
    .mockImplementationOnce(async () => reply(3, [[0, 2000, '测试。'], [168_000, 170_000, '检查。']]))
    .mockImplementationOnce(async () => reply(4, [[0, 2000, '检查。'], [109_000, 111_000, '结束。']]))
  vi.stubGlobal('fetch', send)
  const audio = (async function* () { for (let i = 0; i < 447; i++) yield new Float32Array(16_000).fill(0.02) })()
  const result = await externalTranscript('meeting', { them: audio }, model)
  expect(result.map(s => [s.startMs, s.speaker, s.text])).toEqual([
    [79_000, 'Speaker 1', '第一段 review。'], [90_000, 'Speaker 1', '继续下一段。'],
    [168_000, 'Speaker 1', '测试。'], [336_000, 'Speaker 1', '检查。'], [445_000, 'Speaker 1', '结束。'],
  ])
  expect(send).toHaveBeenCalledTimes(5)
})

it('breaks long remote turns at timed phrases and preserves text missing from word timings', async () => {
  const speaker_id = 9
  const send = vi.fn<typeof fetch>().mockImplementation(async () => Response.json({ output: { sentences: [
    { speaker_id, begin_time: 500, end_time: 8000, text: '核对 API。然后继续。', words: [
      { begin_time: 500, end_time: 2000, text: '核对 API', punctuation: '。' },
      { begin_time: 4500, end_time: 8000, text: '然后继续', punctuation: '。' },
    ] },
    { speaker_id, begin_time: 9000, end_time: 12_000, text: '我会检查 roadmap 并提交。', words: [
      { begin_time: 11_000, end_time: 12_000, text: '并提交。' },
    ] },
  ] } }))
  vi.stubGlobal('fetch', send)
  const audio = (async function* () { yield new Float32Array(16_000 * 13).fill(0.02) })()
  const result = await externalTranscript('meeting', { them: audio }, model)
  expect(result.map(s => [s.startMs, s.speaker, s.text])).toEqual([
    [500, 'Speaker 1', '核对 API。'], [4500, 'Speaker 1', '然后继续。'], [9000, 'Speaker 1', '我会检查 roadmap 并提交。'],
  ])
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
        controller.enqueue(encode(`data: ${JSON.stringify({ output: { text: sentence.text + second.text, sentences: [sentence, { ...sentence, sentence_id: 7 }, second] } })}\n\n`))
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

it('omits old API copies without suppressing another speaker or a later repetition', () => {
  const first = { track: 'me', speaker: 'me', startMs: 100, endMs: 1500, text: '通过 API 检查状态。' }
  const anotherTrack = { ...first, track: 'them', speaker: 'Speaker 1' }
  const later = { ...first, startMs: 1700, endMs: 2700 }
  expect(withoutTranscriptCopies([first, { ...first, startMs: 109 }, anotherTrack, later])).toEqual([first, anotherTrack, later])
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
