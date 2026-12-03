import { EventEmitter } from 'node:events'
import type WebSocket from 'ws'
import { expect, it, vi } from 'vitest'
import { openRealtime } from '../src/main/modelProviders/realtime'
import { temporaryAudio, transcribeFileUrl, useLongTranscription } from '../src/main/modelProviders/fileTranscription'
import { QWEN_FILE_MODEL, QWEN_LIVE_MODEL } from '../src/shared/modelProviders'
import { externalLiveTranscription } from '../src/main/settings'

const model = { endpoint: 'https://workspace.cn-beijing.maas.aliyuncs.com', model: 'qwen-audio-3.1-asr-flash', liveModel: QWEN_LIVE_MODEL, fileModel: QWEN_FILE_MODEL, apiKey: 'test-key' }

it('keeps live audio behind its explicit preference and routes a seven-minute file to the asynchronous model', () => {
  const external = { ...model, mode: 'external' as const }
  expect(externalLiveTranscription({ modelProviders: { transcription: external } })).toBe(true)
  expect(externalLiveTranscription({ modelProviders: { transcription: external }, transcriptionTiming: 'after-call' })).toBe(false)
  expect(externalLiveTranscription({ modelProviders: { transcription: { ...external, liveModel: undefined } } })).toBe(false)
  expect(useLongTranscription(model, 447_000)).toBe(true)
  expect(useLongTranscription(model, 180_000)).toBe(false)
  expect(useLongTranscription(model, 180_000, 3)).toBe(true)
  expect(useLongTranscription({ ...model, fileModel: undefined }, 447_000)).toBe(false)
})

it('opens the authenticated WebSocket, waits for task-started and emits an interim sentence before the task ends', async () => {
  const wire = Object.assign(new EventEmitter(), { readyState: 1, bufferedAmount: 0, send: vi.fn(), close: vi.fn(), terminate: vi.fn() })
  const connect = vi.fn(() => wire as unknown as WebSocket)
  const preview = vi.fn()
  const stream = openRealtime(model, preview, connect)
  const event = (type: string, sentence?: unknown) => wire.emit('message', Buffer.from(JSON.stringify({
    header: { task_id, event: type }, payload: { output: { sentence } },
  })))
  expect(connect.mock.calls).toHaveLength(1)
  expect(connect).toHaveBeenCalledWith(new URL('wss://workspace.cn-beijing.maas.aliyuncs.com/api-ws/v1/inference'), expect.objectContaining({ headers: { Authorization: 'Bearer test-key' } }))
  stream.push(Float32Array.from([0.02, 0.16]))
  expect(wire.send).not.toHaveBeenCalled()
  wire.emit('open')
  const { header: { task_id }, payload } = JSON.parse(wire.send.mock.calls[0][0])
  expect(payload).toMatchObject({ model: QWEN_LIVE_MODEL, parameters: { format: 'pcm', sample_rate: 16000 } })
  event('task-started')
  expect(wire.send.mock.calls[1][0]).toBeInstanceOf(Buffer)
  expect(wire.send.mock.calls[1][0]).toHaveLength(4)
  event('result-generated', { begin_time: 0, end_time: 800, text: '开始 review', sentence_end: false })
  expect(preview).toHaveBeenCalledWith({ startMs: 0, endMs: 800, text: '开始 review', final: false })
  stream.finish()
  expect(JSON.parse(wire.send.mock.calls.at(-1)![0]).header.action).toBe('finish-task')
  event('task-finished')
  await stream.done
  expect(wire.close).toHaveBeenCalledOnce()
})

it('uploads via signed storage, submits a single diarization task and downloads without forwarding the API key', async () => {
  const signal = AbortSignal.timeout(1000)
  const fetcher = vi.fn<typeof fetch>().mockImplementation(async url => {
    const target = new URL(String(url))
    if (target.pathname === '/api/v1/uploads') return Response.json({ data: {
      upload_dir: 'dashscope-instant/example', upload_host: 'https://dashscope-file-demo.oss-cn-beijing.aliyuncs.com',
      oss_access_key_id: 'oss-example', signature: 'sig', policy: 'policy', x_oss_object_acl: 'private', x_oss_forbid_overwrite: 'true',
    } })
    if (target.hostname.startsWith('dashscope-file')) return new Response(null)
    if (target.pathname.endsWith('/transcription')) return Response.json({ output: { task_id: 'job-1' } })
    if (target.pathname === '/api/v1/tasks/job-1') return Response.json({ output: { task_status: 'SUCCEEDED', results: [{ subtask_status: 'SUCCEEDED', transcription_url: 'https://example.com/result.json' }] } })
    return Response.json({ transcripts: [{ sentences: [{ speaker_id: 2, begin_time: 100, end_time: 1800, text: '开始 review。' }] }] })
  })
  const url = await temporaryAudio(model, new Blob(['wave']), '.wav', signal, fetcher)
  const result = await transcribeFileUrl(model, url, true, 3, signal, fetcher)
  expect(result.transcripts?.[0].sentences?.[0]).toMatchObject({ speaker_id: 2, text: '开始 review。' })
  const [, upload, submit, , download] = fetcher.mock.calls
  expect(String(fetcher.mock.calls[0][0])).toBe(`https://dashscope.aliyuncs.com/api/v1/uploads?action=getPolicy&model=${QWEN_FILE_MODEL}`)
  expect(upload[1]?.headers).toBeUndefined()
  expect(submit[1]?.headers).toMatchObject({ Authorization: 'Bearer test-key', 'X-DashScope-OssResourceResolve': 'enable' })
  expect(JSON.parse(String(submit[1]?.body))).toMatchObject({ input: { file_urls: [url] }, parameters: { diarization_enabled: true, speaker_count: 3 } })
  expect(download[1]?.headers).toBeUndefined()
})
