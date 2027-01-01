import { randomUUID } from 'node:crypto'
import { openAsBlob } from 'node:fs'
import { stat } from 'node:fs/promises'
import { extname } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import type { Track } from '../capture'
import type { Segment } from '../store'
import { feedRecording } from '../asr/backfill'
import { EchoDetector } from '../asr/echoDetect'
import { isDashScopeNoWords } from './http'
import { externalTranscript, finishExternalTranscript } from './transcription'
import { ProviderError, type ExternalModel } from './preferences'

const API = '/api/v1'
const MAX_LENGTH = 2 * 60 * 60 * 1000
export const useLongTranscription = (model: ExternalModel, durationMs?: number | null, count?: number | null) =>
  !!model.fileModel && (durationMs ?? 0) <= MAX_LENGTH && ((durationMs ?? 0) >= 300_000 || (count ?? 0) >= 2)

const statusError = (status: number) => new ProviderError(status === 401 || status === 403 ? 'authentication'
  : [400, 404, 405, 413, 422].includes(status) ? 'unsupported' : 'unreachable', status)

function httpsUrl(value: unknown): URL {
  if (typeof value !== 'string') throw new ProviderError('unsupported')
  let url: URL
  try { url = new URL(value) } catch { throw new ProviderError('unsupported') }
  if (url.protocol !== 'https:' || url.username || url.password) throw new ProviderError('unsupported')
  return url
}

async function request(fetcher: typeof fetch, signal: AbortSignal, url: URL, init?: RequestInit, asr = false) {
  let reply: Response
  try { reply = await fetcher(url, { ...init, redirect: 'error', signal: AbortSignal.any([signal, AbortSignal.timeout(300_000)]) }) }
  catch { signal.throwIfAborted(); throw new ProviderError('unreachable') }
  if (asr && reply.status === 400) {
    const error = await reply.json().catch(() => null)
    signal.throwIfAborted()
    if (isDashScopeNoWords(error)) return Response.json(error)
    throw statusError(400)
  }
  if (!reply.ok) { await reply.body?.cancel().catch(() => {}); throw statusError(reply.status) }
  return reply
}

const headersFor = (model: ExternalModel) => ({ Authorization: `Bearer ${model.apiKey}` })

export async function temporaryAudio(model: ExternalModel, audio: Blob, extension: string, signal: AbortSignal, fetcher = fetch) {
  const endpoint = new URL(API + '/uploads', model.endpoint)
  if (/^[\w-]+\.cn-beijing\.maas\.aliyuncs\.com$/.test(endpoint.hostname)) endpoint.hostname = 'dashscope.aliyuncs.com'
  if (/^[\w-]+\.ap-southeast-1\.maas\.aliyuncs\.com$/.test(endpoint.hostname)) endpoint.hostname = 'dashscope-intl.aliyuncs.com'
  endpoint.search = new URLSearchParams({ action: 'getPolicy', model: model.fileModel! }).toString()
  const { data } = await (await request(fetcher, signal, endpoint, { headers: headersFor(model) })).json()
  if (!data || typeof data.upload_dir !== 'string' || !/^dashscope-instant\/[\w/.-]+$/.test(data.upload_dir)) throw new ProviderError('unsupported')
  const host = httpsUrl(data.upload_host)
  if (!/^[\w-]+\.oss[-\w]*\.aliyuncs\.com$/.test(host.hostname)) throw new ProviderError('unsupported')
  if (audio.size > Math.min(2_000, Number(data.max_file_size_mb) || 2_000) * 1024 * 1024) throw statusError(413)
  const name = randomUUID() + extension
  const key = `${data.upload_dir}/${name}`
  const form = new FormData()
  for (const [field, value] of Object.entries({ OSSAccessKeyId: data.oss_access_key_id, Signature: data.signature, policy: data.policy,
    'x-oss-object-acl': data.x_oss_object_acl, 'x-oss-forbid-overwrite': data.x_oss_forbid_overwrite, key, success_action_status: '200' })) {
    if (typeof value !== 'string') throw new ProviderError('unsupported')
    form.set(field, value)
  }
  form.set('file', audio, name)
  const upload = await request(fetcher, signal, host, { method: 'POST', body: form })
  await upload.body?.cancel().catch(() => {})
  return `oss://${key}`
}

type FileResult = { transcripts?: { sentences?: { begin_time?: number; end_time?: number; text?: string; speaker_id?: string | number }[] }[] }

export async function transcribeFileUrl(model: ExternalModel, fileUrl: string, remote: boolean, count: number | undefined, signal: AbortSignal,
  fetcher = fetch, pollMs = 3000): Promise<FileResult> {
  if (!fileUrl.startsWith('oss://')) httpsUrl(fileUrl)
  const headers = headersFor(model)
  const submit = await request(fetcher, signal, new URL(API + '/services/audio/asr/transcription', model.endpoint), {
    method: 'POST', headers: { ...headers, 'Content-Type': 'application/json', 'X-DashScope-Async': 'enable',
      ...(fileUrl.startsWith('oss://') ? { 'X-DashScope-OssResourceResolve': 'enable' } : {}) },
    body: JSON.stringify({ model: model.fileModel, input: { file_urls: [fileUrl] }, parameters: { diarization_enabled: remote && count !== 1,
      ...(remote && count && count >= 2 && count <= 100 ? { speaker_count: count } : {}) } }),
  }, true)
  const submission = await submit.json()
  if (isDashScopeNoWords(submission) || isDashScopeNoWords(submission?.output)) return { transcripts: [] }
  const id = submission?.output?.task_id
  if (typeof id !== 'string' || !/^[\w-]{1,100}$/.test(id)) throw new ProviderError('unsupported')
  const task = new URL(API + `/tasks/${id}`, model.endpoint)
  const job = AbortSignal.any([signal, AbortSignal.timeout(45 * 60 * 1000)])
  for (;;) {
    const response = await (await request(fetcher, job, task, { headers }, true)).json()
    const output = response?.output
    // One file per job. Only the exact no-speech condition is a successful empty track.
    if (isDashScopeNoWords(response) || isDashScopeNoWords(output) ||
        (output?.results?.length === 1 && isDashScopeNoWords(output.results[0]))) return { transcripts: [] }
    if (output?.task_status === 'SUCCEEDED') {
      const item = output.results?.find((entry: { subtask_status?: string }) => entry?.subtask_status === 'SUCCEEDED')
      return (await request(fetcher, job, httpsUrl(item?.transcription_url))).json()
    }
    if (!['PENDING', 'RUNNING'].includes(output?.task_status)) throw new ProviderError('unsupported')
    await wait(pollMs, undefined, { signal: job })
  }
}

type Line = Omit<Segment, 'id'>
type Decode = (file: string) => AsyncIterable<Float32Array>

// One interrupted meeting, in memory only. Never reuse a completed track for a
// different recording, configuration or file revision. Keep no keys or audio.
let retry: { key: string; lines: Line[] } | undefined

async function fileLines(id: string, model: ExternalModel, track: Track, file: string, count: number | undefined,
  signal: AbortSignal, decode: Decode, preview: (lines: Line[]) => void): Promise<Line[]> {
  let result: FileResult
  try {
    const url = await temporaryAudio(model, await openAsBlob(file), extname(file), signal)
    result = await transcribeFileUrl(model, url, track === 'them', count, signal)
  } catch (error) {
    signal.throwIfAborted()
    if (!(error instanceof ProviderError) || ![400, 404, 405, 413, 422].includes(error.status ?? 0)) throw error
    // A rejected file format/size should never make us re-upload the other track.
    return externalTranscript(id, { [track]: decode(file) }, model, signal, preview)
  }
  if (!Array.isArray(result.transcripts)) throw new ProviderError('unsupported')
  const speakers = new Map<string | number, string>()
  const lines: Line[] = []
  for (const sentence of result.transcripts.flatMap(t => t.sentences ?? [])) {
    const { begin_time, end_time, text, speaker_id } = sentence
    if (typeof begin_time !== 'number' || typeof end_time !== 'number' || !Number.isFinite(begin_time) || !Number.isFinite(end_time) || begin_time < 0 || end_time <= begin_time || !text?.trim()) continue
    if (track === 'them' && speaker_id != null && !speakers.has(speaker_id)) speakers.set(speaker_id, `Speaker ${speakers.size + 1}`)
    const speaker = track === 'me' ? 'me' : count === 1 ? 'Speaker 1' : speaker_id == null ? null : speakers.get(speaker_id)!
    lines.push({ meetingId: id, track, startMs: Math.round(begin_time), endMs: Math.round(end_time), text, speaker })
  }
  return lines
}

export async function longTranscript(id: string, model: ExternalModel, files: Partial<Record<Track, string>>, count: number | null | undefined,
  signal: AbortSignal, fetched: ((lines: Line[]) => void) | undefined, decode: Decode) {
  const echo = new EchoDetector()
  const active = new Set<Track>()
  // A muted Windows mic can have an entire padded Opus file. Inspect both
  // tracks in bounded, aligned blocks before deciding who the hint refers to.
  const tracks: Partial<Record<Track, AsyncIterable<Float32Array>>> = {}
  for (const track of ['them', 'me'] as const) {
    if (files[track]) tracks[track] = decode(files[track])
  }
  if (tracks.them && !tracks.me) {
    // An imported file has no second track to align. Start uploading at first sound.
    for await (const samples of tracks.them) {
      signal.throwIfAborted()
      if (samples.some(x => Math.abs(x) > 1e-6)) { active.add('them'); break }
    }
  } else await feedRecording({
    tracks, backlogMs: () => 0, stopped: () => signal.aborted,
    push(track, ms, samples) {
      if (!active.has(track) && samples.some(x => Math.abs(x) > 1e-6)) active.add(track)
      if (files.me && files.them) echo.push(track, ms, samples)
    },
  })
  signal.throwIfAborted()
  const remoteCount = count && count > Number(active.has('me')) ? count - Number(active.has('me')) : undefined
  const lines: Line[] = []
  const finish = (extra: Line[] = []) => finishExternalTranscript([...lines, ...extra].map(line => ({ ...line })), echo)
  if (active.has('them')) {
    const file = files.them!
    const info = await stat(file)
    const key = JSON.stringify([id, file, info.size, info.mtimeMs, info.ctimeMs, new URL(model.endpoint).origin, model.fileModel, model.model, remoteCount])
    if (retry?.key !== key) retry = undefined
    const remote = retry?.lines ?? await fileLines(id, model, 'them', file, remoteCount, signal, decode, partial => fetched?.(finish(partial)))
    if (active.has('me')) retry = { key, lines: remote }
    lines.push(...remote)
    fetched?.(finish())
  }
  if (active.has('me')) {
    signal.throwIfAborted()
    const mic = await fileLines(id, model, 'me', files.me!, undefined, signal, decode, partial => fetched?.(finish(partial)))
    lines.push(...mic)
  }
  signal.throwIfAborted()
  retry = undefined
  return finish()
}
