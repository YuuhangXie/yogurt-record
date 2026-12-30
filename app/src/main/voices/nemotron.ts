import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp, open, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import type { CatalogVoices } from '@yogurt/picker'
import model from './nemotron-model.json'
import { helperDecode } from '../asr/backfill'
import { wavBytes } from '../asr/transcribe'
import { wavHeader } from '../asr/cleanMic'
import type { TellApart } from './index'

export const nemotronModel: CatalogVoices = model

export function nemotronBinary(): string | undefined {
  const name = process.platform === 'win32' ? 'nemo-speech.exe' : 'nemo-speech'
  const relative = ['bin', 'nemotron', 'bin', name]
  return [process.resourcesPath && join(process.resourcesPath, ...relative), join(__dirname, '../../resources', ...relative), join(__dirname, '../../../resources', ...relative)].find(file => file && existsSync(file)) || undefined
}

async function toPcm(source: string, dest: string, helper: string, signal: AbortSignal) {
  const output = await open(dest, 'wx')
  let samples = 0
  try {
    await output.write(wavHeader(0))
    for await (const chunk of helperDecode(helper, source)) {
      signal.throwIfAborted()
      await output.write(wavBytes(chunk).subarray(44))
      samples += chunk.length
    }
    await output.write(wavHeader(samples), 0, 44, 0)
  } finally { await output.close() }
}

export function decodeNemotron(json: string) {
  const output = JSON.parse(json) as { segments?: Array<{ start: number; end: number; speaker: number }> }
  if (!Array.isArray(output.segments)) throw new Error('Nemotron returned no speaker timeline')
  const turns = output.segments.flatMap(s => Number.isInteger(s.speaker) && Number.isFinite(s.start) && Number.isFinite(s.end) && s.end > s.start && s.start >= 0
    ? [{ startMs: Math.round(s.start * 1000), endMs: Math.round(s.end * 1000), voice: s.speaker }] : [])
  // voiceOfLines expects contiguous, zero-based groups.
  const byVoice = [...new Set(turns.map(t => t.voice))]
  return { turns: turns.map(t => ({ ...t, voice: byVoice.indexOf(t.voice) })), voices: byVoice.length }
}

export const nemotronProcess = (binary: string): TellApart => async (request, signal) => {
  signal.throwIfAborted()
  const temp = await mkdtemp(join(tmpdir(), 'yogurt-diarization-'))
  try {
    const audio = request.file.endsWith('.wav') ? request.file : join(temp, 'audio.wav')
    if (audio !== request.file) await toPcm(request.file, audio, request.helper, signal)
    // A manual preview can surface short replies. Keep the automatic pass conservative.
    const shortReplies = request.review ? ['--onset', '0.45', '--offset', '0.35', '--min-duration-on', '0.15'] : []
    const { stdout } = await promisify(execFile)(binary, ['diarize', audio, '--model', request.embedding, '--device', 'cpu', '--preset', 'v3-streaming', ...shortReplies, '--format', 'json'], { signal, windowsHide: true, maxBuffer: 16 * 1024 * 1024 })
    return decodeNemotron(stdout)
  } finally { await rm(temp, { force: true, recursive: true }) }
}
