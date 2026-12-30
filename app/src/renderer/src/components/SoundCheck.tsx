import { useEffect, useRef, useState } from 'react'
import { t } from '../../../shared/i18n'
import type { ScreenAudio, SoundTest } from '../../../shared/screenRecording'

export function SoundCheck({ source, choice, disabled, running, onRunning }: {
  source: string; choice: ScreenAudio; disabled: boolean; running: boolean; onRunning: (yes: boolean) => void
}) {
  const [levels, setLevels] = useState({ me: 0, them: 0 })
  const [result, setResult] = useState<SoundTest | null>()
  const player = useRef<HTMLAudioElement>(null)
  const [playing, setPlaying] = useState<'me' | 'them'>()
  const run = useRef(0)
  const audio = window.yogurt.screenRecording
  const clear = () => {
    const p = player.current
    if (!p) return
    p.pause()
    if (p.src) URL.revokeObjectURL(p.src)
    p.removeAttribute('src')
  }
  useEffect(() => {
    const off = audio.testLevel(setLevels)
    const p = player.current
    return () => {
      run.current++
      off()
      audio.stopTest()
      p?.pause()
      if (p?.src) URL.revokeObjectURL(p.src)
    }
  }, [audio])
  async function test() {
    if (running) { audio.stopTest(); return }
    const seq = ++run.current
    clear()
    setPlaying(undefined)
    setResult(undefined)
    setLevels({ me: 0, them: 0 })
    onRunning(true)
    const data = await audio.soundTest(source, choice).catch(() => null)
    if (seq === run.current) { setResult(data); onRunning(false) }
  }
  function play(track: 'me' | 'them') {
    const p = player.current, bytes = result?.[track]
    if (!p || !bytes) return
    clear()
    if (playing === track) { setPlaying(undefined); return }
    p.src = URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' }))
    setPlaying(track)
    void p.play().catch(() => setPlaying(undefined))
  }
  const tracks = (['them', 'me'] as const).filter(track => track === 'me' ? choice.microphone : choice.mode !== 'off')
  return <div className="screen-test">
    <button type="button" className="workspace-button" disabled={!source || disabled} onClick={() => void test()}>{running ? t('Stop test') : t('Test audio for 5 seconds')}</button>
    {tracks.map(track => <div key={track}>
      <span>{track === 'me' ? t('Microphone') : t('App or system')}</span>
      {result ? result[track] ? <button type="button" onClick={() => play(track)} className="ghost-btn">{playing === track ? t('Stop playback') : t('Listen')}</button>
        : <span role="status" className="text-danger">{t('No sound detected')}</span>
        : <meter min={0} max={1} value={running ? levels[track] : 0} aria-label={track === 'me' ? t('Microphone') : t('App or system')} />}
    </div>)}
    {result === null && <span className="text-danger" role="alert">{t('Test stopped. Check your audio settings and try again.')}</span>}
    <audio ref={player} onEnded={() => setPlaying(undefined)} />
  </div>
}
