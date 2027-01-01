import { useCallback, useEffect, useRef, useState } from 'react'
import { t } from '../../../shared/i18n'
import { VideoExport } from './VideoExport'
import { Video, Loader } from './Icons'
import { toasts } from './TrashToast'
import type { ScreenRecordingApi } from '../../../shared/screenRecording'
import { reduceFillers } from '../fillerPreference'
import { withoutFillers } from '../../../shared/transcriptFillers'
import { Modal } from './Modal'
import { transcriptSpeaker } from '../../../shared/transcript'

export function MeetingVideo({ id, finished }: { id: string; finished: boolean }) {
  const [status, setStatus] = useState<Awaited<ReturnType<ScreenRecordingApi['status']>>>(null)
  const [attaching, setAttaching] = useState(false)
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
  if (!finished || !status) return null
  if (status === 'attachable') {
    const attach = async () => {
      setAttaching(true)
      const result = await window.yogurt.screenRecording.attach(id).catch(() => 'invalid')
      setAttaching(false)
      if (result === 'invalid') toasts.add({ title: t('Choose the original MP4 with matching audio duration.') })
    }
    const Icon = attaching ? Loader : Video
    return <button type="button" className="ghost-btn workspace-icon" disabled={attaching} data-testid="attach-video"
      aria-label={t('Attach original video')} title={t('Attach original video')} onClick={() => void attach()}>
      <Icon size={16} aria-hidden="true" />
    </button>
  }
  return <>
    <button type="button" className="ghost-btn workspace-icon" data-testid="meeting-video"
      aria-label={t('Watch recording')} title={t('Watch recording')} onClick={() => setOpen(true)}><Video size={16} aria-hidden="true" /></button>
    {open && <VideoPlayback id={id} imported={status === 'imported'} close={() => setOpen(false)} />}
  </>
}

function VideoPlayback({ id, imported, close }: { id: string; imported: boolean; close: () => void }) {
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
      const transcript = window.yogurt.transcript
      const [stored, draft] = await Promise.all([transcript.get(id), imported ? transcript.draft(id) : []])
      const lines = stored.length ? stored : draft
      if (!active || version !== requested) return
      // Keep the user's on/off selection when a correction or a saved transcript arrives.
      for (const cue of Array.from(track.cues ?? [])) track.removeCue(cue)
      const compact = reduceFillers()
      for (const line of lines) {
        if (line.hidden || !line.text.trim() || line.endMs <= line.startMs) continue
        const text = `${transcriptSpeaker(line)}：${(compact ? withoutFillers(line.text) : line.text).trim()}`.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
        track.addCue(new VTTCue(line.startMs / 1000, line.endMs / 1000, text))
      }
      setHasCaptions(!!track.cues?.length)
    }
    const changed = (meetingId: string) => { if (meetingId === id) void refresh().catch(() => {}) }
    const transcript = window.yogurt.transcript
    const offNames = transcript.onSpeakers(changed), offReplaced = transcript.onReplaced(changed)
    const offDraft = imported && transcript.onDraft(changed)
    const offSegment = imported && transcript.onSegment(line => changed(line.meetingId))
    void refresh().catch(() => {})
    return () => { active = false; offNames(); offReplaced(); if (offDraft) offDraft(); if (offSegment) offSegment() }
  }, [id, videoElement, imported])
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
    // An imported MP4 carries its own synchronized audio. Do not play them.wav on top of it.
    if (imported) return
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
  }, [id, imported])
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
