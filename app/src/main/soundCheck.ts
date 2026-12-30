import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { setTimeout as delay } from 'node:timers/promises'
import { startCapture } from './capture'
import { wavBytes } from './asr/transcribe'
import type { RecordingAudio } from './screenAudio'
import type { SoundTest } from '../shared/screenRecording'

// Exercise the recorder with the same device and process scope as the real call.
// No meeting, ASR session, history entry or cloud request is created.
export async function soundCheck(config: RecordingAudio, mic: string | null, signal: AbortSignal,
  level: (value: { me: number; them: number }) => void, start = startCapture, ms = 5000): Promise<SoundTest> {
  const dir = await mkdtemp(join(tmpdir(), 'yogurt-sound-check-'))
  try {
    signal.throwIfAborted()
    const input = start(dir, { systemAudio: config.system, mic, micMuted: !config.microphone })
    const channels = {
      me: config.microphone ? new Float32Array(80000) : null,
      them: config.system !== 'off' ? new Float32Array(80000) : null,
    }
    let failed = false
    input.on('level', value => level({
      me: channels.me ? value.me : 0, them: channels.them ? value.them : 0,
    }))
    input.on('warn', code => {
      if (code === 'app-audio-unavailable' || code === 'no-system-audio') channels.them = null
      if (code === 'no-mic' || code === 'mic-gone') channels.me = null
    })
    input.on('ended', result => { failed = result.crashed })
    input.on('pcm', (track, at, samples) => {
      const channel = channels[track], index = Math.round(at * 16)
      if (channel && index >= 0 && index < channel.length) channel.set(samples.subarray(0, channel.length - index), index)
    })
    try { await delay(ms, undefined, { signal }) } finally { await input.stop() }
    signal.throwIfAborted()
    if (failed) throw new Error('Audio test interrupted')
    const clip = (samples: Float32Array | null) => samples?.some(v => Math.abs(v) > 0.0001)
      ? Uint8Array.from(wavBytes(samples)).buffer : null
    return { me: clip(channels.me), them: clip(channels.them) }
  } finally { await rm(dir, { force: true, recursive: true, maxRetries: 3 }) }
}
