import { currentMicState, onCaptureStart, onRecordingEvent, recordingPaused, type Track } from '../capture'
import { micIsOff } from '../../shared/types'
import { onMeetingStop } from '../meeting'
import type { Segment } from '../store'
import { openRealtime } from './realtime'
import { ProviderError, type ExternalModel } from './preferences'
import { withoutTranscriptCopies } from '../../shared/transcriptCopies'

type Preview = Omit<Segment, 'id'>
type Channel = { stream: ReturnType<typeof openRealtime>; end: number }

export function hookExternalLive(modelForRecording: () => ExternalModel | undefined, changed: (id: string) => void) {
  let current: { id: string; lines: Map<string, Preview>; channels: Partial<Record<Track, Channel>>; update?: NodeJS.Timeout } | undefined
  const stopTracks = (session: NonNullable<typeof current>) => {
    for (const track of ['me', 'them'] as const) {
      session.channels[track]?.stream.finish()
      delete session.channels[track]
    }
  }
  onMeetingStop(m => {
    if (current?.id !== m.id) return
    stopTracks(current)
    clearTimeout(current.update)
    current = undefined
    changed(m.id)
  })
  onRecordingEvent(event => { if (current && event.t === 'paused' && event.paused && event.meetingId === current.id) stopTracks(current) })
  onCaptureStart((capture, id) => {
    const model = modelForRecording()
    if (!model?.liveModel) return
    if (current?.id === id) stopTracks(current)
    else current = { id, lines: new Map(), channels: {} }
    const session = current
    const retryAt = { me: 0, them: 0 }
    let micMuted = micIsOff(currentMicState(id) ?? 'on')
    capture.on('mic-boundary', event => {
      micMuted = event.muted
      if (micMuted) { session.channels.me?.stream.finish(); delete session.channels.me }
    })
    capture.on('ended', () => { if (current === session) stopTracks(session) })
    capture.on('pcm', (track, at, samples) => {
      if (current !== session || recordingPaused(id) || (track === 'me' && micMuted) || !samples.length || Date.now() < retryAt[track]) return
      let channel = session.channels[track]
      if (channel && at - channel.end > 1500) {
        channel.stream.finish()
        delete session.channels[track]
        channel = undefined
      }
      if (!channel) {
        const stream = openRealtime(model, line => {
          if (current !== session) return
          const startMs = Math.round(at + line.startMs)
          session.lines.set(`${track}:${startMs}`, { meetingId: id, track, startMs, endMs: Math.round(at + line.endMs), text: line.text, speaker: track === 'me' ? 'me' : null })
          if (session.lines.size > 300) session.lines.delete(session.lines.keys().next().value!)
          session.update ??= setTimeout(() => { session.update = undefined; if (current === session) changed(id) }, 160)
        })
        channel = session.channels[track] = { stream, end: at }
        void stream.done.catch(error => {
          if (session.channels[track]?.stream !== stream) return
          delete session.channels[track]
          retryAt[track] = error instanceof ProviderError && (error.reason === 'authentication' || error.reason === 'unsupported') ? Infinity : Date.now() + 5000
          console.warn('External live transcription interrupted', (error as Error).message)
        })
      }
      const gap = Math.max(0, Math.round((at - channel.end) * 16))
      if (gap > 320) channel.stream.push(new Float32Array(gap))
      channel.stream.push(samples)
      channel.end = at + samples.length / 16
    })
  })
  return (id: string) => current?.id === id ? withoutTranscriptCopies([...current.lines.values()].sort((a, b) => a.startMs - b.startMs)) : undefined
}
