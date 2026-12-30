import { randomUUID } from 'node:crypto'
import { setTimeout as wait } from 'node:timers/promises'
import WebSocket from 'ws'
import { wavBytes } from '../asr/transcribe'
import { ProviderError, type ExternalModel } from './preferences'

const RATE = 16_000
const BUFFER_BYTES = 8 * RATE * 2
export type RealtimeSentence = { text: string; startMs: number; endMs: number; final: boolean }

export function openRealtime(model: ExternalModel, onSentence: (line: RealtimeSentence) => void,
  connect = (url: URL, options: WebSocket.ClientOptions) => new WebSocket(url, options), onReady?: () => void) {
  const url = new URL('/api-ws/v1/inference', model.endpoint)
  url.protocol = 'wss:'
  const socket = connect(url, { headers: { Authorization: `Bearer ${model.apiKey}` }, handshakeTimeout: 10_000, maxPayload: 1024 ** 2 })
  const id = randomUUID().replaceAll('-', '')
  let state: 'connecting' | 'ready' | 'closed' = 'connecting'
  let finishing = false, sampleCount = 0, pendingBytes = 0
  const pending: Buffer[] = []
  let resolve!: () => void, reject!: (error: Error) => void
  const done = new Promise<void>((ok, fail) => { resolve = ok; reject = fail })
  let timer: NodeJS.Timeout
  const close = (error?: Error) => {
    if (state === 'closed') return
    state = 'closed'
    clearTimeout(timer)
    pending.length = 0
    if (error) { reject(error); socket.terminate() }
    else { resolve(); if (socket.readyState === WebSocket.OPEN) socket.close() }
  }
  const timeout = () => { clearTimeout(timer); timer = setTimeout(() => close(new ProviderError('unreachable')), 12_000) }
  const command = (action: string, payload: unknown) => socket.send(JSON.stringify({ header: { action, task_id: id, streaming: 'duplex' }, payload }))
  const finishTask = () => { command('finish-task', { input: {} }); timeout() }
  timeout()
  socket.on('open', () => {
    command('run-task', { task_group: 'audio', task: 'asr', function: 'recognition', model: model.liveModel,
      parameters: { format: 'pcm', sample_rate: RATE }, input: {} })
  })
  socket.on('unexpected-response', (_request, response) => {
    const status = response.statusCode
    response.resume()
    close(new ProviderError(status === 401 || status === 403 ? 'authentication' : status === 404 ? 'unsupported' : 'unreachable', status))
  })
  socket.on('error', () => close(new ProviderError('unreachable')))
  socket.on('close', () => close(new ProviderError('unreachable')))
  socket.on('message', data => {
    let event
    try { event = JSON.parse(data.toString()) } catch { close(new ProviderError('unsupported')); return }
    if (event?.header?.task_id !== id || state === 'closed') return
    switch (event.header.event) {
      case 'task-started':
        if (state !== 'connecting') break
        state = 'ready'
        onReady?.()
        clearTimeout(timer)
        for (const pcm of pending) socket.send(pcm)
        pending.length = 0
        if (finishing) finishTask()
        break
      case 'result-generated': {
        const sentence = event.payload?.output?.sentence
        const startMs = sentence?.begin_time, text = sentence?.text
        const endMs = sentence?.end_time ?? Math.round(sampleCount / (RATE / 1000))
        if (typeof text === 'string' && text.trim() && Number.isFinite(startMs) && startMs >= 0 && Number.isFinite(endMs) && endMs > startMs)
          onSentence({ text, startMs, endMs, final: sentence.sentence_end === true })
        break
      }
      case 'task-failed': close(new ProviderError('unsupported')); break
      case 'task-finished': close(); break
    }
  })
  return {
    done,
    push(samples: Float32Array) {
      if (state === 'closed' || finishing || !samples.length) return
      const pcm = wavBytes(samples).subarray(44)
      if ((state === 'connecting' ? pendingBytes : socket.bufferedAmount) + pcm.byteLength > BUFFER_BYTES) {
        close(new ProviderError('unreachable'))
        return
      }
      sampleCount += samples.length
      if (state === 'ready') socket.send(pcm)
      else { pending.push(pcm); pendingBytes += pcm.byteLength }
    },
    finish() {
      if (finishing || state === 'closed') return
      finishing = true
      if (state === 'ready') finishTask()
    },
    abort() { close(new ProviderError('unreachable')) },
  }
}

export async function probeRealtime(model: ExternalModel, samples: Float32Array) {
  let heard = false
  const stream = openRealtime(model, sentence => { if (sentence.final) heard = true })
  const feed = async () => {
    for (let i = 0; i < samples.length; i += RATE / 10) {
      stream.push(samples.subarray(i, i + RATE / 10))
      await wait(100)
    }
    stream.finish()
  }
  try { await Promise.all([stream.done, feed()]) } finally { stream.abort() }
  if (!heard) throw new ProviderError('test-no-speech')
}
