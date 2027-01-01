import { afterEach, expect, it, vi } from 'vitest'
import { longTranscript, transcribeFileUrl } from '../src/main/modelProviders/fileTranscription'

const model = { endpoint: 'https://example.com', model: 'short', fileModel: 'long', apiKey: 'test' }
const silent = { code: 'CLIENT_ERROR', message: 'ASR_RESPONSE_HAVE_NO_WORDS' }
const file = 'package.json'
const paths = { them: file, me: './' + file }
const signal = () => AbortSignal.timeout(5000)
const url = 'oss://test'
const speech = async function* () { yield new Float32Array(8000).fill(0.1) }
afterEach(() => vi.unstubAllGlobals())

it('only treats exact ASR no-words conditions as silence on submit, task and subtask', async () => {
  for (const response of [
    Response.json(silent, { status: 400 }),
    Response.json({ output: { task_status: 'FAILED', ...silent } }),
    Response.json({ output: { task_status: 'FAILED', results: [{ subtask_status: 'FAILED', ...silent }] } }),
  ]) {
    const send = vi.fn<typeof fetch>()
    if (response.ok) send.mockResolvedValueOnce(Response.json({ output: { task_id: 'job' } }))
    send.mockResolvedValueOnce(response)
    expect(await transcribeFileUrl(model, url, true, 2, signal(), send)).toEqual({ transcripts: [] })
  }
  for (const status of [400, 401, 403, 500]) {
    const send = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ ...silent, message: 'Invalid format' }, { status }))
    await expect(transcribeFileUrl(model, url, true, 2, signal(), send)).rejects.toMatchObject({ status })
  }
})

function server(mic?: Response) {
  const parameters: {speaker_count?: number; diarization_enabled: boolean}[] = []
  const fetcher = vi.fn<typeof fetch>(async (value, init) => {
    const target = new URL(String(value))
    if (target.pathname === '/api/v1/uploads') return Response.json({ data: {
      upload_dir: 'dashscope-instant/example', upload_host: 'https://example.oss-cn-beijing.aliyuncs.com',
      oss_access_key_id: 'example', signature: 'sig', policy: 'policy', x_oss_object_acl: 'private', x_oss_forbid_overwrite: 'true',
    } })
    if (target.hostname.startsWith('example.oss-')) return new Response(null)
    if (target.pathname.endsWith('/transcription')) {
      parameters.push(JSON.parse(String(init?.body)).parameters)
      if (parameters.length === 2 && mic) return mic
      return Response.json({ output: { task_id: 'job' } })
    }
    if (target.pathname.endsWith('/tasks/job')) return Response.json({ output: { task_status: 'SUCCEEDED', results: [{ subtask_status: 'SUCCEEDED', transcription_url: 'https://example.com/result' }] } })
    return Response.json({ transcripts: [{ sentences: [{ speaker_id: 2, begin_time: 50, end_time: 400, text: '我想讨论一下这个接口的错误码。' }] }] })
  })
  vi.stubGlobal('fetch', fetcher)
  return parameters
}

it('skips padded silence and gives the full hint to the remote track', async () => {
  const params = server()
  const lines = await longTranscript('listen', model, paths, 3, signal(), undefined, async function* (path) {
    yield new Float32Array(99).fill(path === paths.me ? 1e-14 : 0.1)
  })
  expect(params).toEqual([{ diarization_enabled: true, speaker_count: 3 }])
  expect(lines).toHaveLength(1)
})

it('keeps the remote result on a silent mic response and subtracts one for an active mic', async () => {
  const params = server(Response.json(silent, { status: 400 }))
  const lines = await longTranscript('active', model, paths, 3, signal(), undefined, speech)
  expect(params).toEqual([{ diarization_enabled: true, speaker_count: 2 }, { diarization_enabled: false }])
  expect(lines.map(l => l.track)).toEqual(['them'])
})

it('retries only the failed mic after an authentication failure, without hiding identical uncorrelated answers', async () => {
  const params = server(Response.json({}, { status: 401 }))
  const run = () => longTranscript('retry', model, paths, 2, signal(), undefined, speech)
  await expect(run()).rejects.toMatchObject({ reason: 'authentication' })
  const lines = await run()
  expect(params).toEqual(Array(3).fill({ diarization_enabled: false }))
  expect(lines.filter(l => !l.hidden)).toHaveLength(2)
  await run()
  expect(params).toHaveLength(5)
})

it('marks microphone copies as recoverable echoes only with correlated audio', async () => {
  server()
  const lines = await longTranscript('echo', model, paths, null, signal(), undefined, async function* (path) {
    for (let i = 0; i < 250; i++) yield Float32Array.from({ length: 1600 }, (_, j) =>
      (path === paths.me ? 0.02 : 0.1) * (1 + Math.sin((10 * i + Math.floor(j / 160)) ** 2)))
  })
  expect(lines.find(l => l.track === 'me')).toMatchObject({ hidden: true, echoConfident: true })
  expect(lines.filter(l => !l.hidden)).toHaveLength(1)
})

it('starts a single-track file job after the first non-silent block and closes the probe', async () => {
  const params = server()
  const closed = vi.fn(), extra = vi.fn()
  await longTranscript('import', model, { them: file }, 3, signal(), undefined, async function* () {
    try {
      yield new Float32Array(16000)
      yield new Float32Array(16000).fill(.2)
      extra()
    } finally { closed() }
  })
  expect(closed).toHaveBeenCalledOnce()
  expect(extra).not.toHaveBeenCalled()
  expect(params).toEqual([{ diarization_enabled: true, speaker_count: 3 }])
})
