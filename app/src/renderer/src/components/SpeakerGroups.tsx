import { useState, type FormEvent } from 'react'
import { t } from '../../../shared/i18n'
import { type GroupPreview, MAX_EXPECTED_SPEAKERS, validSpeakerCount } from '../../../shared/transcriptEdits'
import type { Segment } from '../../../shared/types'
import { AUDIO_SPEAKER } from '../../../shared/audioUpload'

export function SpeakerGroups({ id, lines, expected, allowRegroup }: { allowRegroup?: boolean; id: string; lines: Segment[]; expected: number | null }) {
  const [input, setInput] = useState(expected == null ? '' : String(expected))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(false)
  const [preview, setPreview] = useState<GroupPreview>()
  const [checking, setChecking] = useState(false)
  const [message, setMessage] = useState('')
  const [ignored, setIgnored] = useState<Set<number>>(new Set())
  async function check() {
    setChecking(true)
    setMessage('')
    setError(false)
    setIgnored(new Set())
    try {
      const result = await window.yogurt.transcript.regroup(id)
      if (typeof result !== 'string') setPreview(result)
      else setMessage(result === 'missing-model' ? t('Enable speaker identification and download its model first.')
        : result === 'missing-audio' ? t('No saved audio for this meeting.')
        : result === 'busy' ? t('Finish recording or transcription before regrouping.')
        : t('Could not regroup. The transcript is unchanged.'))
    } catch { setError(true) } finally { setChecking(false) }
  }
  async function apply() {
    if (!preview) return
    setSaving(true)
    try {
      const ids = preview.changes.filter(c => !ignored.has(c.id)).map(c => c.id)
      const result = await window.yogurt.transcript.applyGroups(id, preview.token, ids)
      setPreview(undefined)
      setMessage(result === 'saved' ? t('Speaker changes applied. You can undo this in the transcript.') : t('The transcript changed. Preview the groups again.'))
    } catch { setError(true) } finally { setSaving(false) }
  }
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
  if (preview) {
    const byId = new Map(lines.map(l => [l.id, l]))
    return <>
      <strong>{t('Review speaker changes')}</strong>
      <p className="settings-description">{t('Detected speaker groups')} {preview.groups} · {t('Kept names')} {preview.protectedLines} · {t('Uncertain lines left alone')} {preview.uncertain}</p>
      {preview.changes.length === 0 ? <p className="settings-description">{t('No speaker changes suggested.')}</p> :
        <div className="regroup-preview">{preview.changes.map(c => <label key={c.id}>
          <input type="checkbox" disabled={saving} checked={!ignored.has(c.id)} onChange={e => {
            const next = new Set(ignored)
            if (e.target.checked) next.delete(c.id)
            else next.add(c.id)
            setIgnored(next)
          }} />
          <span><strong>{c.before || t('Unknown speaker')} → {c.after}</strong><br />{byId.get(c.id)?.text}</span>
        </label>)}</div>}
      <div className="speaker-group-row">
        <button type="button" className="ghost-btn" disabled={saving} onClick={() => setPreview(undefined)}>{t('Back')}</button>
        {!!preview.changes.length && <button type="button" className="workspace-button primary" disabled={saving || ignored.size === preview.changes.length} onClick={() => void apply()}>{t('Apply selected')} ({preview.changes.length - ignored.size})</button>}
      </div>
    </>
  }
  return <>
    <form className="speaker-group-row" onSubmit={event => void saveCount(event)}>
      <label>{t('Expected speakers')}
        <input className="settings-name-field" type="number" min={1} max={MAX_EXPECTED_SPEAKERS} step={1}
          placeholder={t('Auto')} value={input} disabled={saving || checking} onChange={event => setInput(event.target.value)} />
      </label>
      <button className="workspace-button" disabled={saving || !validSpeakerCount(count) || count === expected}>{t('Save')}</button>
      {error && <p role="alert" className="settings-description">{t('The transcript could not be edited. Try again.')}</p>}
    </form>
    <p className="settings-description">{t('Count all speakers, including yourself if you spoke. Save to use this count for regrouping or supported file transcription.')}</p>
    <p className="settings-description">{t('Detected speaker groups')} <strong>{detected}</strong></p>
    {allowRegroup && lines.length > 0 && <>
      <button type="button" className="workspace-button" disabled={saving || checking || count !== expected} onClick={() => void check()}>{checking ? t('Identifying speakers…') : t('Preview new groups')}</button>
      <p className="settings-description">{t('Analyzes saved audio locally. Your words and manually assigned speakers stay unchanged.')}</p>
      {message && <p role="status" className="settings-description">{message}</p>}
    </>}
    {detected > 0 && expected != null && expected !== detected && <p className="settings-description">{t('Detected and expected speaker counts differ.')}</p>}
  </>
}
