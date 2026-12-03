import { useEffect, useRef, useState } from 'react'
import { t } from '../../../shared/i18n'
import { Video } from './Icons'
import { Modal } from './Modal'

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
  const audio = useRef<HTMLAudioElement[]>([])
  const [error, setError] = useState(false)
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
    <video controls playsInline preload="metadata" src={'yogurt-audio://' + id + '/screen'} ref={video}
      onPlay={() => sync(true)} onPause={() => sync()} onSeeking={() => sync()} onSeeked={() => sync(true)}
      onVolumeChange={() => sync()} onRateChange={() => sync()} onTimeUpdate={() => sync()}
      onError={() => setError(true)} />
    {error && <p role="alert" className="settings-description text-danger">{t('The video recording could not be played.')}</p>}
    <div className="modal-actions"><button type="button" className="workspace-button" onClick={close}>{t('Close')}</button></div>
  </Modal>
}
