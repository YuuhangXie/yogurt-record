import {
  ALL_FORMATS, AudioBufferSink, AudioSample, AudioSampleSource, CanvasSource, CustomSource, Input, Mp4OutputFormat,
  Output, StreamTarget, VideoSampleSink, canEncodeAudio, canEncodeVideo, type WrappedAudioBuffer,
} from 'mediabunny'
import type { VideoExportApi, VideoJob, VideoTrack } from '../../shared/videoExport'

const RATE = 48000
const BLOCK = 1024 * 1024

// Channel timestamps are meeting-relative. A missing interval is silence,
// including a microphone muted part way through a meeting.
function channel(source: AsyncIterator<WrappedAudioBuffer>) {
  let current: WrappedAudioBuffer | undefined, ended = false, heard = false
  return {
    async mix(out: Float32Array, offset: number) {
      while (!ended) {
        if (!current) {
          const item = await source.next()
          if (item.done) {
            ended = true
            if (!heard) throw new Error('No decodable audio')
            return
          }
          current = item.value
          heard = true
        }
        const { buffer, timestamp, duration } = current
        const start = Math.round(timestamp * RATE), end = Math.round((timestamp + duration) * RATE)
        if (start >= offset + out.length) return
        for (let c = 0; c < buffer.numberOfChannels; c++) {
          const plane = buffer.getChannelData(c)
          for (let t = Math.max(offset, start); t < Math.min(end, offset + out.length); t++) {
            const pos = (t - start) * buffer.sampleRate / RATE
            const a = Math.min(plane.length - 1, Math.floor(pos)), b = Math.min(plane.length - 1, a + 1)
            out[t - offset] += (plane[a] + (plane[b] - plane[a]) * (pos - a)) / buffer.numberOfChannels
          }
        }
        if (end > offset + out.length) return
        current = undefined
      }
    },
    close: () => source.return?.(),
  }
}

export async function encodeMeetingVideo(api: VideoExportApi, job: VideoJob, signal: AbortSignal, report: (percent: number) => void) {
  const { sizes, token } = job
  const inputs: Input[] = []
  const audio: Array<ReturnType<typeof channel>> = []
  function open(track: VideoTrack) {
    const input = new Input({ formats: ALL_FORMATS, source: new CustomSource({
      getSize: () => sizes[track]!,
      maxCacheSize: 8 * BLOCK,
      read: async (start, end) => {
        signal.throwIfAborted()
        const data = new Uint8Array(end - start)
        for (let p = start; p < end; p += BLOCK) {
          signal.throwIfAborted()
          data.set(await api.read(token, track, p, Math.min(BLOCK, end - p)), p - start)
        }
        return data
      },
    }) })
    inputs.push(input)
    return input
  }
  const output = new Output({
    format: new Mp4OutputFormat({ fastStart: false }),
    target: new StreamTarget(new WritableStream({
      async write({ position, data }) {
        for (let i = 0; i < data.length; i += BLOCK) {
          signal.throwIfAborted()
          await api.write(token, position + i, data.slice(i, i + BLOCK))
        }
      },
    }), { chunked: true, chunkSize: BLOCK }),
  })
  try {
    const screen = open('screen')
    const track = await screen.getPrimaryVideoTrack()
    if (!track) throw new Error('Missing screen')
    let duration = await track.computeDuration()
    if (!Number.isFinite(duration) || duration <= 0) throw new Error('Invalid recording duration')
    for (const kind of ['them', 'me'] as const) if (sizes[kind]) {
      const input = await open(kind).getPrimaryAudioTrack()
      if (!input || !await input.canDecode()) throw new Error('Audio cannot be read')
      // A paused or stopped recorder can flush the two streams at different times.
      const end = await input.computeDuration()
      if (Number.isFinite(end)) duration = Math.max(duration, end)
      audio.push(channel(new AudioBufferSink(input).buffers()))
    }
    const w = await track.getDisplayWidth(), h = await track.getDisplayHeight()
    const scale = Math.min(1, 1920 / w, 1080 / h)
    const width = Math.max(2, Math.floor(w * scale / 2) * 2), height = Math.max(2, Math.floor(h * scale / 2) * 2)
    if (!await canEncodeVideo('avc', { width, height, bitrate: 3000000 }) ||
      (audio.length && !await canEncodeAudio('aac', { numberOfChannels: 1, sampleRate: RATE, bitrate: 96000 }))) {
      throw new Error('codec')
    }
    const canvas = new OffscreenCanvas(width, height)
    const context = canvas.getContext('2d', { alpha: false })!
    const video = new CanvasSource(canvas, { codec: 'avc', bitrate: 3000000, keyFrameInterval: 2 })
    const sound = audio.length ? new AudioSampleSource({ codec: 'aac', bitrate: 96000 }) : undefined
    output.addVideoTrack(video)
    if (sound) output.addAudioTrack(sound)
    await output.start()
    let next = 0, frames = 0, last = -1
    const writeSound = async (until: number) => {
      if (!sound) return
      const stop = Math.round(Math.min(duration, until) * RATE)
      while (next < stop) {
        signal.throwIfAborted()
        const data = new Float32Array(Math.min(12000, stop - next))
        for (const stream of audio) await stream.mix(data, next)
        for (let i = 0; i < data.length; i++) data[i] = Math.max(-1, Math.min(1, data[i]))
        const sample = new AudioSample({ format: 'f32', data, numberOfChannels: 1, sampleRate: RATE, timestamp: next / RATE })
        try { await sound.add(sample) } finally { sample.close() }
        next += data.length
      }
    }
    for await (const sample of new VideoSampleSink(track).samples()) {
      try {
        signal.throwIfAborted()
        if (sample.timestamp <= last) continue
        if (next / RATE <= sample.timestamp) await writeSound(sample.timestamp + 0.25)
        context.fillStyle = '#000'
        context.fillRect(0, 0, width, height)
        sample.drawWithFit(context, { fit: 'contain' })
        await video.add(sample.timestamp, sample.duration)
        last = sample.timestamp
        frames++
        report(Math.min(99, Math.floor(last / duration * 100)))
      } finally { sample.close() }
    }
    if (!frames) throw new Error('No video frames')
    // Hold the last frame for the audio tail. Never trim a final word to fit the screen.
    if (duration - last > 1 / 30) await video.add(duration - 1 / 30, 1 / 30)
    video.close()
    await writeSound(duration)
    sound?.close()
    signal.throwIfAborted()
    await output.finalize()
  } catch (error) {
    await output.cancel().catch(() => {})
    throw error
  } finally {
    await Promise.allSettled(audio.map(a => a.close()))
    for (const input of inputs) input.dispose()
  }
}
