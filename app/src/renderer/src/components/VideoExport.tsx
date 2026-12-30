import { useEffect, useRef, useState } from 'react'
import { t } from '../../../shared/i18n'

export function VideoExport({ id, pause }: { id: string; pause: () => void }) {
  const [available, setAvailable] = useState<Array<'me' | 'them'>>()
  const [choose, setChoose] = useState(false)
  const [me, setMe] = useState(true), [them, setThem] = useState(true)
  const [progress, setProgress] = useState<number>()
  const [message, setMessage] = useState('')
  const current = useRef<AbortController | null>(null)
  useEffect(() => {
    let active = true
    void window.yogurt.audio.tracks(id).then(tracks => { if (active) setAvailable(tracks) }, () => {})
    return () => { active = false; current.current?.abort() }
  }, [id])
  async function save() {
    if (!available || current.current) return
    pause()
    const task = new AbortController()
    current.current = task
    setProgress(0)
    setMessage('')
    const api = window.yogurt.videoExport
    try {
      const job = await api.start(id, available.filter(track => track === 'me' ? me : them))
      if (!job) return
      try {
        const { encodeMeetingVideo } = await import('../exportVideo')
        await encodeMeetingVideo(api, job, task.signal, setProgress)
        task.signal.throwIfAborted()
      } catch (e) {
        await api.finish(job.token, false).catch(() => {})
        throw e
      }
      await api.finish(job.token, true)
      setMessage(t('Video exported.'))
      setChoose(false)
    } catch (error) {
      if (!task.signal.aborted) {
        console.warn('Video export failed', error instanceof Error ? error.message : 'unknown')
        setMessage(error instanceof Error && error.message === 'codec' ? t('This computer cannot encode H.264 or AAC.')
          : t('MP4 export failed. Check the recording and available disk space.'))
      }
    } finally {
      current.current = null
      setProgress(undefined)
    }
  }
  if (!available) return null
  return <div className="recording-export">
    {message && <span role="status">{message}</span>}
    {progress != null ? <>
      <progress max="100" value={progress} aria-label={t('Export MP4')} />{progress}%
      <button type="button" className="ghost-btn" onClick={() => current.current?.abort()}>{t('Cancel export')}</button>
    </> : choose ? <>
      {available.includes('them') && <label><input type="checkbox" checked={them} onChange={e => setThem(e.target.checked)} /> {t('Include meeting audio')}</label>}
      {available.includes('me') && <label><input type="checkbox" checked={me} onChange={e => setMe(e.target.checked)} /> {t('Include microphone audio')}</label>}
      <button type="button" className="ghost-btn" onClick={() => setChoose(false)}>{t('Cancel')}</button>
      <button type="button" className="workspace-button primary" onClick={() => void save()}>{t('Save video')}</button>
    </> : <button type="button" className="workspace-button" onClick={() => { setChoose(true); setMessage('') }}>{t('Export MP4')}</button>}
  </div>
}
