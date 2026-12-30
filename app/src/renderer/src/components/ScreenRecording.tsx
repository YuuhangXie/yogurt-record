import { useEffect, useState } from 'react'
import { t } from '../../../shared/i18n'
import { MAX_EXPECTED_SPEAKERS, validSpeakerCount } from '../../../shared/transcriptEdits'
import type { ScreenAudio, ScreenSource, ScreenSourceKind } from '../../../shared/screenRecording'
import { SoundCheck } from './SoundCheck'
import { Modal } from './Modal'
import { Monitor } from './Icons'
import { toasts } from './TrashToast'

function record(id: string, stream: MediaStream) {
  const api = window.yogurt.screenRecording
  const recorder = new MediaRecorder(stream, {
    mimeType: MediaRecorder.isTypeSupported('video/webm;codecs=vp8') ? 'video/webm;codecs=vp8' : 'video/webm',
    videoBitsPerSecond: 2_000_000,
  })
  const input = document.createElement('video'), canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')
  input.srcObject = stream
  input.muted = true
  let started = performance.now(), paused: number | undefined, elapsedPause = 0
  let serial = Promise.resolve(), stopped = false
  const frame = () => {
    if (!ctx || !input.videoWidth || !input.videoHeight || recorder.state !== 'recording') return
    const scale = Math.min(1, 1600 / input.videoWidth, 1000 / input.videoHeight)
    canvas.width = Math.round(input.videoWidth * scale)
    canvas.height = Math.round(input.videoHeight * scale)
    ctx.drawImage(input, 0, 0, canvas.width, canvas.height)
    const at = Math.max(0, Math.round(performance.now() - started - elapsedPause))
    const image = new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.78))
    serial = serial.then(async () => {
      const jpeg = await image
      if (jpeg) await api.frame(id, at, await jpeg.arrayBuffer())
    }).catch(console.error)
  }
  const timer = setInterval(frame, 25_000)
  const stop = () => {
    if (stopped) return
    stopped = true
    frame()
    if (recorder.state !== 'inactive') recorder.stop()
  }
  const off = api.onState(state => {
    if (state.id !== id) return
    if (state.state === 'stop') stop()
    else if (state.state === 'pause' && recorder.state === 'recording') { paused = performance.now(); recorder.pause() }
    else if (state.state === 'resume' && recorder.state === 'paused') {
      elapsedPause += performance.now() - (paused ?? performance.now())
      paused = undefined
      recorder.resume()
      frame()
    }
  })
  recorder.ondataavailable = event => {
    if (event.data.size) serial = serial.then(async () => api.append(id, await event.data.arrayBuffer())).catch(error => {
      console.error('Screen recording write failed', error)
      stop()
    })
  }
  recorder.onstop = () => {
    off()
    clearInterval(timer)
    input.pause()
    input.srcObject = null
    for (const track of stream.getTracks()) track.stop()
    void serial.then(() => api.finish(id)).catch(error => {
      console.error('Screen recording could not be saved', error)
      toasts.add({ title: t('The video recording could not be saved.') })
    })
  }
  recorder.onerror = stop
  for (const track of stream.getVideoTracks()) track.addEventListener('ended', stop, { once: true })
  try {
    started = performance.now()
    recorder.start(1500)
    void input.play().then(frame, () => {})
  } catch (error) {
    clearInterval(timer)
    off()
    input.srcObject = null
    throw error
  }
}

export function ScreenRecordingDialog({ folderId, initialKind = 'screen', onClose }: { folderId?: string; initialKind?: ScreenSourceKind; onClose: () => void }) {
  const [kind, setKind] = useState(initialKind)
  const [sources, setSources] = useState<ScreenSource[]>()
  const [selected, setSelected] = useState('')
  const [mode, setMode] = useState<ScreenAudio['mode']>('all')
  const [count, setCount] = useState('')
  const expectedSpeakerCount = count.trim() ? Number(count) : null
  const [microphone, setMicrophone] = useState<boolean>()
  const windows = window.yogurt.platform === 'win32'
  const canIsolate = kind === 'window' && !!sources?.some(source => source.appAudio)
  const [opening, setBusy] = useState(false)
  const [testing, setTesting] = useState(false)
  const busy = opening || testing
  const [failed, setFailed] = useState(false)
  const [transcription, setTranscription] = useState<{ timing: 'live' | 'after-call' | 'manual'; needsLiveModel: boolean }>()
  useEffect(() => {
    let active = true
    const prefs = window.yogurt.settings.get()
    void prefs.then(settings => { if (active) setMicrophone(settings.recordMicrophone) }, () => { if (active) setMicrophone(false) })
    void Promise.all([prefs, window.yogurt.modelProviders.get()]).then(([settings, models]) => {
      if (active) setTranscription({ timing: settings.transcriptionTiming, needsLiveModel: models.transcription.mode === 'external' && !models.transcription.liveModel })
    }).catch(() => {})
    return () => { active = false }
  }, [])
  useEffect(() => {
    let active = true
    setSelected('')
    setMode(old => old === 'app' ? 'off' : old)
    setSources(undefined)
    setFailed(false)
    void window.yogurt.screenRecording.sources(kind).then(value => {
      if (active) setSources(value)
    }, () => { if (active) { setSources([]); setFailed(true) } })
    return () => { active = false }
  }, [kind])
  const start = async () => {
    setBusy(true)
    setFailed(false)
    let stream: MediaStream | undefined
    let id: string | null = null
    const api = window.yogurt.screenRecording
    try {
      if (microphone === undefined || !await api.select(selected, { mode, microphone, expectedSpeakerCount: mode === 'off' && !microphone ? null : expectedSpeakerCount })) throw new Error('Capture source changed')
      stream = await navigator.mediaDevices.getDisplayMedia({ audio: false,
        video: { width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 24 } } })
      id = await api.begin(folderId)
      if (!id) throw new Error('Screen recording could not start')
      record(id, stream)
      onClose()
    } catch {
      for (const track of stream?.getTracks() ?? []) track.stop()
      if (id) await api.finish(id).catch(() => {})
      setFailed(true)
    } finally { setBusy(false) }
  }
  const title = t('Record screen or window')
  const settings = window.yogurt.platform === 'darwin' && (failed || sources?.length === 0)
  return <Modal title={title} onCancel={onClose} busy={busy} testId="screen-recording-picker">
    <div className="screen-picker">
      <label>{t('Recording source')}
        <select className="settings-select" disabled={busy} value={kind} onChange={e => setKind(e.target.value === 'window' ? 'window' : 'screen')}>
          <option value="screen">{t('Screen')}</option><option value="window">{t('App window')}</option>
        </select>
      </label>
      {sources?.length ? <div className="screen-source-grid" role="group" aria-label={t('Recording source')}>
        {sources.map(source => <button key={source.id} type="button" className="screen-source workspace-button"
          disabled={busy} aria-pressed={selected === source.id} onClick={() => setSelected(source.id)}>
          {source.thumbnail ? <img src={source.thumbnail} alt="" /> : <Monitor size={25} aria-hidden="true" />}
          <span title={source.name}>{source.name}</span>
        </button>)}
      </div> : <p className="settings-description" role="status">{sources ? t('No recording sources found.') : t('Loading…')}</p>}
      <div className="screen-audio-options">
        {windows && <label>{t('Sound source')}
          <select className="settings-select" disabled={busy} value={mode} onChange={e => setMode(e.target.value as ScreenAudio['mode'])}>
            <option value="all">{t('All system audio')}</option>
            {canIsolate && <option value="app">{t('Selected app only')}</option>}
            <option value="off">{t('No system audio')}</option>
          </select>
        </label>}
        <label className="screen-mic-option"><input type="checkbox" checked={microphone ?? false} disabled={busy || microphone === undefined}
          onChange={e => setMicrophone(e.target.checked)} /> {t('Record microphone')}</label>
        {(mode !== 'off' || microphone) && <label>{t('Expected speakers')}
          <input type="number" min={1} max={MAX_EXPECTED_SPEAKERS} step={1} className="settings-name-field" disabled={busy}
            title={t('Count all speakers, including yourself if you spoke. Save to use this count for regrouping or supported file transcription.')}
            placeholder={t('Auto')} value={count} onChange={e => setCount(e.target.value)} />
        </label>}
      </div>
      {windows && !opening && microphone !== undefined && (microphone || mode !== 'off') &&
        <SoundCheck key={JSON.stringify([selected, mode, microphone])} source={selected} choice={{ mode, microphone }}
          running={testing} onRunning={setTesting} disabled={!selected} />}
      {mode === 'app' && <p className="settings-description">{t('Includes child processes and may include other tabs. Check the audio level after starting.')}</p>}
      {kind === 'window' && mode === 'all' && <p className="settings-description">{t('Other apps and notifications may also be recorded.')}</p>}
      {mode === 'off' && microphone === false && <p className="settings-description">{t('Video only. No audio will be transcribed.')}</p>}
      {(mode !== 'off' || microphone) && transcription && <div className="settings-description">
        {transcription.timing === 'live' ? t('Yogurt transcribes while you record.') : transcription.timing === 'manual'
          ? t('You can transcribe each call when you are ready.') : transcription.needsLiveModel
            ? t('Configure a real-time model to transcribe while recording.') : t('Yogurt transcribes after you stop recording.')}
        {transcription.timing !== 'live' && <button type="button" className="ghost-btn ms-2" onClick={() => { onClose(); window.yogurt.nav.go('/settings/recording') }}>{t('Model settings')}</button>}
      </div>}
      {(failed || settings) && <p role={failed ? 'alert' : undefined} className="settings-description text-danger">{mode === 'app' ? t('Could not capture this app. Select the window again or choose another sound source.') : t('Screen recording could not start. Check your screen recording permission and try again.')}</p>}
      {settings && <button type="button" className="workspace-button" onClick={() => void window.yogurt.permissions.open('systemAudio')}>{t('Open System Settings')}</button>}
    </div>
    <div className="modal-actions">
      <button type="button" className="ghost-btn" disabled={busy} onClick={onClose}>{t('Cancel')}</button>
      <button type="button" className="workspace-button primary" disabled={busy || !selected || ((mode !== 'off' || microphone) && !validSpeakerCount(expectedSpeakerCount)) || microphone === undefined || (mode === 'app' && !canIsolate)} onClick={() => void start()}>{t('Record')}</button>
    </div>
  </Modal>
}

export function openScreenRecording(folderId?: string) {
  document.dispatchEvent(new CustomEvent('screen-recording-open', { detail: { folderId } }))
}

export function ScreenRecordingHost() {
  const [request, setRequest] = useState<{ folderId?: string; initialKind?: ScreenSourceKind }>()
  useEffect(() => {
    let mounted = true
    const open = (e: Event) => setRequest((e as CustomEvent<{ folderId?: string }>).detail)
    const openFromPrompt = () => {
      void window.yogurt.screenRecording.takeOpenRequest().then(open => {
        if (open && mounted) setRequest({ initialKind: 'window' })
      }).catch(() => {})
    }
    document.addEventListener('screen-recording-open', open)
    const off = window.yogurt.screenRecording.onOpenRequest(openFromPrompt)
    // StrictMode can replay mounting before an IPC reply arrives.
    queueMicrotask(() => { if (mounted) openFromPrompt() })
    return () => { mounted = false; off(); document.removeEventListener('screen-recording-open', open) }
  }, [])
  return request ? <ScreenRecordingDialog key={request.initialKind ?? 'manual'} {...request} onClose={() => setRequest(undefined)} /> : null
}
