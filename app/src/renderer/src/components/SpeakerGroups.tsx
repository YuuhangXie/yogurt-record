import { useState, type FormEvent } from 'react'
import { t } from '../../../shared/i18n'
import { transcriptSpeaker } from '../../../shared/transcript'
import { MAX_EXPECTED_SPEAKERS, validSpeakerCount } from '../../../shared/transcriptEdits'
import type { Segment } from '../../../shared/types'
import { AUDIO_SPEAKER } from '../../../shared/audioUpload'

function SpeakerName({ id, line }: { id: string; line: Segment }) {
  const shown = transcriptSpeaker(line)
  const [name, setName] = useState(shown)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const rename = async (event: FormEvent) => {
    event.preventDefault()
    setError('')
    setSaving(true)
    try {
      const result = await window.yogurt.transcript.edit(id, { kind: 'rename', segmentId: line.id, speaker: name.trim() })
      if (result === 'name-exists') setError(t('That speaker already exists. Use Merge speakers to combine the groups.'))
      else if (result === 'invalid') setError(t('Enter a name.'))
      else if (result !== 'saved') setError(t('The transcript could not be edited. Try again.'))
    } catch {
      setError(t('The transcript could not be edited. Try again.'))
    } finally { setSaving(false) }
  }
  return <form className="speaker-group-row" onSubmit={event => void rename(event)}>
    <label>{shown}<input className="settings-name-field" type="text" value={name} maxLength={60} required
      disabled={saving} onChange={event => setName(event.target.value)} /></label>
    <button className="workspace-button" disabled={saving || !name.trim() || name.trim() === shown}>{t('Save')}</button>
    {error && <p role="alert" className="settings-description">{error}</p>}
  </form>
}

export function SpeakerGroups({ id, lines, expected }: { id: string; lines: Segment[]; expected: number | null }) {
  const [input, setInput] = useState(expected == null ? '' : String(expected))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(false)
  const groups = new Map<string, Segment>()
  for (const line of lines) {
    if (line.hidden) continue
    const key = JSON.stringify([line.track, line.speaker])
    if (!groups.has(key)) groups.set(key, line)
  }
  const count = input.trim() ? Number(input) : null
  const detected = [...groups.values()].filter(line => line.speaker && line.speaker !== AUDIO_SPEAKER).length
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
    <p className="settings-description">{t('Detected speaker groups')} <strong>{detected}</strong></p>
    {detected > 0 && expected != null && expected !== detected && <p className="settings-description">{t('Detected and expected speaker counts differ.')}</p>}
    {[...groups].map(([key, line]) => <SpeakerName key={key} id={id} line={line} />)}
  </>
}
