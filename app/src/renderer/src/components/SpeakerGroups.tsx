import { useState, type FormEvent } from 'react'
import { t } from '../../../shared/i18n'
import { MAX_EXPECTED_SPEAKERS, validSpeakerCount } from '../../../shared/transcriptEdits'
import type { Segment } from '../../../shared/types'
import { AUDIO_SPEAKER } from '../../../shared/audioUpload'

export function SpeakerGroups({ id, lines, expected }: { id: string; lines: Segment[]; expected: number | null }) {
  const [input, setInput] = useState(expected == null ? '' : String(expected))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(false)
  const groups = new Set(lines.filter(line => !line.hidden && line.speaker && line.speaker !== AUDIO_SPEAKER)
    .map(line => JSON.stringify([line.track, line.speaker])))
  const count = input.trim() ? Number(input) : null
  const detected = groups.size
  async function saveCount(event: FormEvent) {
    event.preventDefault()
    if (!validSpeakerCount(count)) return
    setSaving(true)
    try { setError(!await window.yogurt.transcript.speakerCount(id, count)) }
    catch { setError(true) }
    finally { setSaving(false) }
  }
  return <>
    <form className="speaker-group-row" onSubmit={event => void saveCount(event)}>
      <label>{t('Expected speakers')}
        <input className="settings-name-field" type="number" min={1} max={MAX_EXPECTED_SPEAKERS} step={1}
          placeholder={t('Auto')} value={input} disabled={saving} onChange={event => setInput(event.target.value)} />
      </label>
      <button className="workspace-button" disabled={saving || !validSpeakerCount(count) || count === expected}>{t('Save')}</button>
      {error && <p role="alert" className="settings-description">{t('The transcript could not be edited. Try again.')}</p>}
    </form>
    <p className="settings-description">{t('Count everyone speaking, including you. Used on the next supported file transcription. A silent microphone does not count.')}</p>
    <p className="settings-description">{t('Detected speaker groups')} <strong>{detected}</strong></p>
    {detected > 0 && expected != null && expected !== detected && <p className="settings-description">{t('Detected and expected speaker counts differ.')}</p>}
  </>
}
