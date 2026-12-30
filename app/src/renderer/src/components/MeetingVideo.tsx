import { useCallback, useEffect, useRef, useState } from 'react'
import { t } from '../../../shared/i18n'
import { VideoExport } from './VideoExport'
import { Video } from './Icons'
import { Modal } from './Modal'
import { transcriptSpeaker } from '../../../shared/transcript'

export function MeetingVideo({ id, finished }: { id: string; finished: boolean }) {
  const [status, setStatus] = useState<'recording' | 'saved' | null>(null)
  const [open, setOpen] = useState(false)
  useEffect(() => {
    let active = true
    const refresh = () => {
      void window.yogurt.screenRecording.status(id).then(value => { if (active) setStatus(value) }, () => {})
    }
    setStatus(null)
    setOpen(false)
    refresh()
    const off = window.yogurt.meetings.onChange(refresh)
    const deleted = window.yogurt.audio.onDeleted(changed => {
      if (changed === id) { setStatus(null); setOpen(false) }
    })
    return () => { active = false; off(); deleted() }
  }, [id, finished])
  if (status === 'recording') return <span data-testid="meeting-video-recording" className="text-accent" role="img"
    aria-label={t('Recording video')} title={t('Recording video')}><Video size={16} aria-hidden="true" /></span>
  if (!finished || status !== 'saved') return null
  return <>
    <button type="button" className="ghost-btn workspace-icon" data-testid="meeting-video"
      aria-label={t('Watch recording')} title={t('Watch recording')} onClick={() => setOpen(true)}><Video size={16} aria-hidden="true" /></button>
    {open && <VideoPlayback id={id} close={() => setOpen(false)} />}
  </>
}

function VideoPlayback({ id, close }: { id: string; close: () => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const [videoElement, setVideoElement] = useState<HTMLVideoElement | null>(null)
  const attach = useCallback((element: HTMLVideoElement | null) => { video.current = element; setVideoElement(element) }, [])
  const audio = useRef<HTMLAudioElement[]>([])
  const [error, setError] = useState(false)
  const [hasCaptions, setHasCaptions] = useState(false)
  const [captionsOn, setCaptionsOn] = useState(true)
  const captions = useRef<TextTrack | null>(null)
  useEffect(() => {
    if (!videoElement) return
    const track = captions.current ??= videoElement.addTextTrack('captions', t('Transcript'))
    let active = true, version = 0
    const refresh = async () => {
      const requested = ++version
      const lines = await window.yogurt.transcript.get(id)
      if (!active || version !== requested) return
      // Keep the user's on/off selection when a correction or a saved transcript arrives.
      for (const cue of Array.from(track.cues ?? [])) track.removeCue(cue)
      for (const line of lines) {
        if (line.hidden || !line.text.trim() || line.endMs <= line.startMs) continue
        const text = `${transcriptSpeaker(line)}：${line.text.trim()}`.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
        track.addCue(new VTTCue(line.startMs / 1000, line.endMs / 1000, text))
      }
      setHasCaptions(!!track.cues?.length)
    }
    const changed = (meetingId: string) => { if (meetingId === id) void refresh().catch(() => {}) }
    const offNames = window.yogurt.transcript.onSpeakers(changed), offReplaced = window.yogurt.transcript.onReplaced(changed)
    void refresh().catch(() => {})
    return () => { active = false; offNames(); offReplaced() }
  }, [id, videoElement])
  useEffect(() => { if (captions.current) captions.current.mode = captionsOn ? 'showing' : 'hidden' }, [videoElement, captionsOn])
  const sync = (seek = false) => {
    const current = video.current
    if (!current) return
    for (const element of audio.current) {
      if (seek || Math.abs(element.currentTime - current.currentTime) > 0.35) element.currentTime = current.currentTime
      element.volume = current.volume
      element.muted = current.muted
      element.playbackRate = current.playbackRate
      if (current.paused || current.seeking) element.pause()
      else if (element.paused && !element.ended) void element.play().catch(() => {})
    }
  }
  useEffect(() => {
    let active = true
    void window.yogurt.audio.tracks(id).then(tracks => {
      if (!active) return
      audio.current = tracks.map(track => new Audio('yogurt-audio://' + id + '/' + track))
      sync(true)
    }, () => {})
    return () => {
      active = false
      for (const element of audio.current) { element.pause(); element.removeAttribute('src'); element.load() }
      audio.current = []
    }
  }, [id])
  return <Modal title={t('Watch recording')} onCancel={close} testId="meeting-video-player">
    <video controls playsInline preload="metadata" src={'yogurt-audio://' + id + '/screen'} ref={attach}
      onPlay={() => sync(true)} onPause={() => sync()} onSeeking={() => sync()} onSeeked={() => sync(true)}
      onVolumeChange={() => sync()} onRateChange={() => sync()} onTimeUpdate={() => sync()}
      onError={() => setError(true)} />
    {error && <p role="alert" className="settings-description text-danger">{t('The video recording could not be played.')}</p>}
    {!error && <VideoExport id={id} pause={() => video.current?.pause()} />}
    <div className="modal-actions">
      {hasCaptions && <button type="button" className="workspace-button" aria-pressed={captionsOn} onClick={() => setCaptionsOn(on => !on)}>{t('Subtitles')}</button>}
      <button type="button" className="workspace-button" onClick={close}>{t('Close')}</button>
    </div>
  </Modal>
}
