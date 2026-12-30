import { wavBytes } from '../asr/transcribe'
import { echoConfidence } from '../asr/echo'
import { EchoDetector } from '../asr/echoDetect'
import type { Track } from '../capture'
import type { Segment } from '../store'
import { joinSaid } from '../../shared/said'
import { withoutTranscriptCopies } from '../../shared/transcriptCopies'
import { isDashScopeNoWords, providerEvents } from './http'
import { ProviderError, type ExternalModel } from './preferences'

const RATE = 16_000
// 16-bit PCM grows by a third in a data URI. Keep the request well below common 10 MB gateway limits.
const CHUNK = 180 * RATE
const CONTEXT = 12 * RATE
const ENDPOINT = '/api/v1/services/aigc/multimodal-generation/generation'

type Word = { start: number; end: number; text: string }
type Turn = Word & { speaker: string | null; words: Word[] }
type AudioWindow = { samples: Float32Array; at: number; prefix: number }
type CloudWord = { begin_time?: number; end_time?: number; text?: string; punctuation?: string }
type CloudTurn = CloudWord & { sentence_id?: number; sentence_end?: boolean; speaker_id?: number | string | null; words?: CloudWord[] }
type SpeechReply = { code?: string; output?: { text?: string; sentence?: CloudTurn; sentences?: CloudTurn[] } }

function timed(raw: CloudWord, limit: number): Word | undefined {
  const start = raw.begin_time, end = raw.end_time
  if (start == null || end == null || !Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start || !raw.text?.trim() || start >= limit) return
  return { start: Math.round(start), end: Math.min(limit, Math.round(end)), text: raw.text + (raw.punctuation ?? '') }
}

export async function cloudSpeech(model: ExternalModel, samples: Float32Array, remote: boolean, signal?: AbortSignal,
  onPreview?: (turns: Turn[]) => void, fetcher = fetch): Promise<Turn[]> {
  const events = providerEvents(model, ENDPOINT, {
    model: model.model,
    input: { messages: [{ role: 'user', content: [{ type: 'input_audio', input_audio: { data: `data:audio/wav;base64,${wavBytes(samples).toString('base64')}` } }] }] },
    parameters: { format: 'wav', sample_rate: '16000', speaker_diarization_enabled: remote },
  }, signal, fetcher)
  const limit = Math.ceil(samples.length / (RATE / 1000))
  const sentences = new Map<number, CloudTurn>()
  let seenOutput = false, heardText = false
  const turns = (preview: boolean) => [...sentences.values()].flatMap(raw => {
    if (!preview && raw.sentence_end === false) return []
    const words = (raw.words ?? []).flatMap(w => timed(w, limit) ?? [])
    const label = raw.speaker_id
    const speaker = typeof label === 'string' || typeof label === 'number' ? String(label) : null
    const text = raw.text?.trim() ? raw.text + (raw.punctuation ?? '') : ''
    // Some providers return times for only part of a turn. Keep the full spoken text in that case.
    const matchesText = !text || joinSaid(words.map(w => w.text)).replace(/\s/gu, '') === text.replace(/\s/gu, '')
    if (words.length && matchesText) return phraseTurns(words, speaker)
    const line = timed({ ...raw, text, punctuation: undefined }, limit) ?? (words.length && text ? { start: words[0].start, end: words.at(-1)!.end, text } : undefined)
    if (!line) return []
    return [{ ...line, words: [], speaker }]
  })
  for await (const event of events) {
    if (isDashScopeNoWords(event)) return turns(false)
    const result = event as SpeechReply | null
    if (result?.code) throw new ProviderError('unsupported')
    const output = result?.output
    if (!output) continue
    const batch = output.sentences?.length ? output.sentences : output.sentence ? [output.sentence] : []
    if (typeof output.text === 'string' || batch.length) seenOutput = true
    if (output.text?.trim()) heardText = true
    for (const sentence of batch) {
      const key = sentence.sentence_id ?? sentence.begin_time
      if (typeof key === 'number') sentences.set(key, sentence)
    }
    if (batch.length) onPreview?.(turns(true))
  }
  if (!seenOutput || [...sentences.values()].some(sentence => sentence.sentence_end === false)) throw new ProviderError('unsupported')
  const final = turns(false)
  // An endpoint that only returns plain text cannot safely replace a timed transcript.
  if (!final.length && heardText) throw new ProviderError('unsupported')
  return final
}

function phraseTurns(words: Word[], speaker: string | null): Turn[] {
  const turns: Turn[] = []
  let current: Word[] = []
  const flush = () => {
    if (!current.length) return
    turns.push({ start: current[0].start, end: current.at(-1)!.end, text: joinSaid(current.map(w => w.text)), speaker, words: current })
    current = []
  }
  for (const word of words) {
    if (current.length && (word.start - current.at(-1)!.end > 800 || word.end - current[0].start > 8000)) flush()
    current.push(word)
    if (/[。！？.!?]\s*$/.test(word.text)) flush()
  }
  flush()
  return turns
}

async function* audioWindows(input: AsyncIterable<Float32Array>, signal?: AbortSignal): AsyncGenerator<AudioWindow, void> {
  let buffer = new Float32Array(CHUNK), count = 0, offset = 0, prefix = 0
  for await (const part of input) {
    signal?.throwIfAborted()
    let from = 0
    while (from < part.length) {
      const take = Math.min(part.length - from, buffer.length - count)
      buffer.set(part.subarray(from, from + take), count)
      count += take
      from += take
      if (count === buffer.length) {
        yield { samples: buffer, at: offset / 16, prefix: prefix / 16 }
        offset += CHUNK - CONTEXT
        const previous = buffer
        buffer = new Float32Array(CHUNK)
        buffer.set(previous.subarray(CHUNK - CONTEXT))
        count = prefix = CONTEXT
      }
    }
  }
  if (count > prefix) yield { samples: buffer.subarray(0, count), at: offset / 16, prefix: prefix / 16 }
}

function overlap(a: Word, b: Word) { return Math.max(0, Math.min(a.end, b.end) - Math.max(a.start, b.start)) }

/** Link labels across adjacent API windows only when their shared audio supports the match. */
function linkSpeakers(previous: Turn[], next: Turn[], until: number, name: () => string) {
  const votes = new Map<string, Map<string, number>>()
  for (const line of next) {
    if (line.speaker == null || line.start >= until) continue
    const scores = votes.get(line.speaker) ?? new Map<string, number>()
    for (const last of previous) {
      if (last.speaker == null) continue
      const ms = overlap({ ...line, end: Math.min(line.end, until) }, last)
      if (ms > 0) scores.set(last.speaker, (scores.get(last.speaker) ?? 0) + ms)
    }
    votes.set(line.speaker, scores)
  }
  const linked = new Map<string, string>(), used = new Set<string>()
  const candidates = [...votes].flatMap(([from, values]) => {
    const [first, second] = [...values].sort((a, b) => b[1] - a[1])
    return first && first[1] >= 350 && first[1] > (second?.[1] ?? 0) * 1.5 ? [{ from, to: first[0], ms: first[1] }] : []
  }).sort((a, b) => b.ms - a.ms)
  for (const { from, to } of candidates) if (!linked.has(from) && !used.has(to)) { linked.set(from, to); used.add(to) }
  return next.map(line => {
    if (line.speaker == null) return line
    if (!linked.has(line.speaker)) linked.set(line.speaker, name())
    return { ...line, speaker: linked.get(line.speaker)! }
  })
}

/** Transcribe the two saved tracks and publish the result only after both have been read. */
export async function externalTranscript(id: string, tracks: Partial<Record<Track, AsyncIterable<Float32Array>>>, model: ExternalModel,
  signal?: AbortSignal, onPreview?: (lines: Omit<Segment, 'id'>[]) => void): Promise<Omit<Segment, 'id'>[]> {
  let nextSpeaker = 1
  let previous: Turn[] = []
  const segments: Omit<Segment, 'id'>[] = []
  const echo = new EchoDetector()
  const mic = tracks.me && audioWindows(tracks.me, signal)
  const system = tracks.them && audioWindows(tracks.them, signal)

  const read = async (track: Track, { samples, at, prefix }: AudioWindow, maySplit = true): Promise<void> => {
    if (!samples.some(sample => sample !== 0)) {
      if (track === 'them') previous = []
      return
    }
    const link = (result: Turn[], name: () => string) => {
      const absolute = result.map(line => ({ ...line, start: line.start + at, end: line.end + at, words: line.words.map(w => ({ ...w, start: w.start + at, end: w.end + at })) }))
      return track === 'them' ? linkSpeakers(previous, absolute, at + prefix, name) : absolute
    }
    const linesOf = (linked: Turn[]) => linked.flatMap(line => {
      const cut = at + prefix
      if (line.end <= cut) return []
      let { start, text } = line
      if (start < cut) {
        const words = line.words.filter(w => (w.start + w.end) / 2 >= cut)
        if (words.length) {
          start = Math.max(cut, words[0].start)
          text = joinSaid(words.map(w => w.text))
        } else if (!line.words.length && (line.start + line.end) / 2 >= cut) start = cut
        else return []
      }
      return text.trim() && line.end > start ? [{ meetingId: id, track, startMs: start, endMs: line.end, text, speaker: track === 'me' ? 'me' : line.speaker }] : []
    })
    let lastPreview = 0
    const preview = onPreview && ((partial: Turn[]) => {
      const now = Date.now()
      if (now - lastPreview < 250) return
      let next = nextSpeaker
      const lines = linesOf(link(partial, () => `Speaker ${next++}`))
      if (lines.length) { lastPreview = now; onPreview(orderedLines([...segments, ...lines])) }
    })
    let result: Turn[]
    try { result = await cloudSpeech(model, samples, track === 'them', signal, preview) }
    catch (error) {
      if (!maySplit || samples.length < 60 * RATE || !(error instanceof ProviderError) || ![400, 413, 422].includes(error.status ?? 0)) throw error
      const mid = Math.floor(samples.length / 2), overlapStart = mid - CONTEXT
      await read(track, { samples: samples.subarray(0, mid), at, prefix }, false)
      await read(track, { samples: samples.subarray(overlapStart), at: at + overlapStart / 16, prefix: CONTEXT / 16 }, false)
      return
    }
    const linked = link(result, () => `Speaker ${nextSpeaker++}`)
    segments.push(...linesOf(linked))
    onPreview?.(orderedLines(segments))
    if (track === 'them') previous = linked.filter(line => line.end > at + (samples.length - CONTEXT) / 16)
  }

  try {
    for (;;) {
      signal?.throwIfAborted()
      const [micWindow, systemWindow] = await Promise.all([mic?.next(), system?.next()])
      const me = micWindow?.value, them = systemWindow?.value
      if (!me && !them) break
      if (me && them) {
        // Feed the acoustic echo detector in meeting order, excluding the context repeated for the API.
        for (let i = them.prefix * 16; i < Math.min(them.samples.length, me.samples.length); i += 1600) {
          echo.push('them', them.at + i / 16, them.samples.subarray(i, i + 1600))
          echo.push('me', me.at + i / 16, me.samples.subarray(i, i + 1600))
        }
      }
      if (them) await read('them', them)
      if (me) await read('me', me)
    }
  } finally {
    await Promise.all([mic?.return(), system?.return()])
  }
  return finishExternalTranscript(segments, echo)
}

export function finishExternalTranscript(segments: Omit<Segment, 'id'>[], echo: EchoDetector) {
  if (echo.present()) {
    const remote = segments.filter(line => line.track === 'them')
    for (const line of segments) {
      if (line.track !== 'me') continue
      const confidence = echoConfidence(line, remote, { echo: true, correlatedAt: ms => echo.correlatedAt(ms), over: (start, end) => echo.over(start, end), offsetMs: echo.offsetMs() })
      if (confidence) {
        line.hidden = true
        line.echoConfident = confidence === 'high'
      }
    }
  }
  return orderedLines(segments)
}

function orderedLines(segments: Omit<Segment, 'id'>[]) {
  const last = { me: -1, them: -1 }
  return withoutTranscriptCopies([...segments].sort((a, b) => a.startMs - b.startMs)).map(line => {
    // The transcript view identifies a line by track and start time, including overlapping voices.
    const startMs = Math.max(line.startMs, last[line.track] + 1)
    last[line.track] = startMs
    return { ...line, startMs, endMs: Math.max(startMs + 1, line.endMs) }
  }).sort((a, b) => a.startMs - b.startMs)
}
