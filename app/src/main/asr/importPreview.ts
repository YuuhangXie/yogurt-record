import { AUDIO_SPEAKER } from '../../shared/audioUpload'
import type { Segment } from '../store'
import { chunker, type Chunk } from './chunker'
import { createWhisperServer, vadModelPath, whisperServerPath } from './server'
import { createTranscriber, type Transcribe } from './transcribe'

type Draft = Omit<Segment, 'id'> & { localPreview: true }
type Reader = { read: Transcribe; close: () => void }

/** A private local reader. A file-job preview never owns the live meeting's speech server. */
export function previewReader(model: string, cpuOnly: boolean, language: string | undefined, signal: AbortSignal, pidFile?: string): Reader {
  const server = createWhisperServer({ model, binary: whisperServerPath(), vadModel: vadModelPath(), cpuOnly, pidFile })
  const read = createTranscriber({ url: () => { signal.throwIfAborted(); return server.url() }, signal, language: () => language })
  return { read, close: () => { server.kill(); void server.stop().catch(() => {}) } }
}

/**
 * Start with the decoder's first blocks, then seek to the exact next sample in the
 * prepared WAV. Never delay the importer, buffer a whole meeting or save guesses.
 */
export function createImportPreview(id: string, make: (signal: AbortSignal) => Reader, changed: () => void) {
  const abort = new AbortController()
  const { signal } = abort
  const lines: Draft[] = []
  const pending: Float32Array[] = []
  let buffered = 0, paused = false, wake: (() => void) | undefined
  let resume: ((offset: number) => AsyncIterable<Float32Array>) | undefined
  const chunks: Chunk[] = []
  const speech = chunker(c => chunks.push(c))
  let offset = 0, closed = false, reader: Reader | undefined
  const close = () => {
    if (closed) return
    closed = true
    pending.length = 0
    chunks.length = 0
    reader?.close()
    wake?.()
  }
  const drain = async () => {
    while (chunks.length && !signal.aborted) {
      reader ??= make(signal)
      const heard = await reader.read(chunks.shift()!, { partial: true })
      if (signal.aborted) return
      const before = lines.length
      for (const { startMs, endMs, text } of heard) {
        if (text.trim() && endMs > startMs) lines.push({ meetingId: id, track: 'them', speaker: AUDIO_SPEAKER, startMs, endMs, text, localPreview: true })
      }
      if (lines.length !== before) changed()
    }
  }
  const feed = async (samples: Float32Array) => {
    speech.push('them', offset / 16, samples)
    offset += samples.length
    await drain()
  }
  const run = async () => {
    while (!signal.aborted && !resume) {
      const samples = pending.shift()
      if (!samples) await new Promise<void>(resolve => { wake = resolve })
      else { buffered -= samples.length; await feed(samples) }
    }
    if (!resume || signal.aborted) return
    pending.length = 0
    for await (const samples of resume(offset)) {
      if (signal.aborted) return
      await feed(samples)
      if (signal.aborted) return
    }
    speech.flush()
    await drain()
  }
  const finished = run().catch(() => {
    if (!signal.aborted) console.warn('Local transcription preview unavailable. File transcription continues.')
  }).finally(close)
  return {
    id, lines, finished,
    push(samples: Float32Array) {
      if (closed || resume || paused) return
      // Once behind, skip no samples: the WAV supplies the entire remainder.
      if (buffered >= 60 * 16000) { paused = true; return }
      buffered += samples.length
      pending.push(samples)
      wake?.()
    },
    ready(source: NonNullable<typeof resume>) { resume = source; wake?.() },
    stop() { abort.abort(); close() },
  }
}
