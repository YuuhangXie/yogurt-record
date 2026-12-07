import { randomUUID } from 'node:crypto'
import { openAsBlob } from 'node:fs'
import { extname } from 'node:path'
import { setTimeout as wait } from 'node:timers/promises'
import type { Track } from '../capture'
import type { Segment } from '../store'
import { withoutTranscriptCopies } from '../../shared/transcriptCopies'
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

async function request(fetcher: typeof fetch, signal: AbortSignal, url: URL, init?: RequestInit) {
  let reply: Response
  try { reply = await fetcher(url, { ...init, redirect: 'error', signal: AbortSignal.any([signal, AbortSignal.timeout(300_000)]) }) }
  catch { signal.throwIfAborted(); throw new ProviderError('unreachable') }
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
    body: JSON.stringify({ model: model.fileModel, input: { file_urls: [fileUrl] }, parameters: { diarization_enabled: remote,
      ...(remote && count && count >= 2 && count <= 100 ? { speaker_count: count } : {}) } }),
  })
  const id = (await submit.json())?.output?.task_id
  if (typeof id !== 'string' || !/^[\w-]{1,100}$/.test(id)) throw new ProviderError('unsupported')
  const task = new URL(API + `/tasks/${id}`, model.endpoint)
  const job = AbortSignal.any([signal, AbortSignal.timeout(45 * 60 * 1000)])
  for (;;) {
    const { output } = await (await request(fetcher, job, task, { headers })).json()
    if (output?.task_status === 'SUCCEEDED') {
      const item = output.results?.find((entry: { subtask_status?: string }) => entry?.subtask_status === 'SUCCEEDED')
      return (await request(fetcher, job, httpsUrl(item?.transcription_url))).json()
    }
    if (!['PENDING', 'RUNNING'].includes(output?.task_status)) throw new ProviderError('unsupported')
    await wait(pollMs, undefined, { signal: job })
  }
}

export async function longTranscript(id: string, model: ExternalModel, files: Partial<Record<Track, string>>, count: number | null | undefined,
  signal: AbortSignal, fetched?: (lines: Omit<Segment, 'id'>[]) => void) {
  const lines: Omit<Segment, 'id'>[] = []
  const speakers = new Map<string | number, string>()
  const separateTracks = !!files.me && !!files.them
  for (const track of ['them', 'me'] as const) {
    const file = files[track]
    if (!file) continue
    const url = await temporaryAudio(model, await openAsBlob(file), extname(file), signal)
    const result = await transcribeFileUrl(model, url, track === 'them', separateTracks ? undefined : count ?? undefined, signal)
    if (!Array.isArray(result.transcripts)) throw new ProviderError('unsupported')
    let previousStart = -1
    for (const sentence of result.transcripts.flatMap(t => t.sentences ?? []).sort((a, b) => (a.begin_time ?? 0) - (b.begin_time ?? 0))) {
      const { begin_time, end_time, text, speaker_id } = sentence
      if (typeof begin_time !== 'number' || typeof end_time !== 'number' || !Number.isFinite(begin_time) || !Number.isFinite(end_time) || begin_time < 0 || end_time <= begin_time || !text?.trim()) continue
      if (track === 'them' && speaker_id != null && !speakers.has(speaker_id)) speakers.set(speaker_id, `Speaker ${speakers.size + 1}`)
      const startMs = previousStart = Math.max(previousStart + 1, Math.round(begin_time))
      lines.push({ meetingId: id, track, startMs, endMs: Math.max(startMs + 1, Math.round(end_time)), text, speaker: track === 'me' ? 'me' : speaker_id == null ? null : speakers.get(speaker_id)! })
    }
    fetched?.(withoutTranscriptCopies([...lines].sort((a, b) => a.startMs - b.startMs)))
  }
  return withoutTranscriptCopies(lines.sort((a, b) => a.startMs - b.startMs))
}
