import { useEffect, useId, useState, type FormEvent } from 'react'
import { t } from '../../../shared/i18n'
import { transcriptSpeaker } from '../../../shared/transcript'
import type { TranscriptEdit, TranscriptEditResult } from '../../../shared/transcriptEdits'
import type { Segment } from '../../../shared/types'

const NEW = ':new'

export function TranscriptEditor({ mode, line, speakers, onPreview, onSave, onClose }: {
  mode: 'speaker' | 'line'
  line: Segment
  speakers: Array<string | null>
  onPreview: (startMs: number, endMs: number) => void
  onSave: (edit: TranscriptEdit) => Promise<TranscriptEditResult>
  onClose: () => void
}) {
  const speakerField = useId()
  const editingGroup = mode === 'speaker'
  useEffect(() => { if (!editingGroup) onPreview(line.startMs, line.endMs) }, [editingGroup, line.id, line.startMs, line.endMs, onPreview])
  const [text, setText] = useState(line.text)
  const [choice, setChoice] = useState(editingGroup ? '' : line.speaker ?? '')
  const [name, setName] = useState(editingGroup ? line.speaker ?? '' : '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const choices = editingGroup ? speakers.filter(speaker => speaker != null && speaker !== line.speaker) : speakers
  const merging = editingGroup && !!choice
  const speaker = (editingGroup && !merging || choice === NEW ? name.trim() : choice) || null

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const segmentId = line.id
      const result = editingGroup
        ? speaker ? await onSave({ kind: merging ? 'merge' : 'rename', segmentId, speaker }) : 'invalid'
        : await onSave({ kind: 'line', segmentId, speaker, text })
      if (result === 'saved') onClose()
      else if (result === 'name-exists') setError(t('That speaker already exists. Use Merge speakers to combine the groups.'))
      else if (result === 'invalid') setError(t('Enter valid transcript text and a speaker name.'))
      else setError(t('The transcript could not be edited. Try again.'))
    } catch {
      setError(t('The transcript could not be edited. Try again.'))
    } finally {
      setBusy(false)
    }
  }

  return <form className="transcript-editor" aria-label={editingGroup ? t('Speaker group') : t('Edit transcript')} onSubmit={event => void submit(event)}>
    {editingGroup ? <>
      <label>{t('Speaker name')}
        <input className="settings-name-field" value={name} maxLength={60} required={!merging}
          onChange={event => { setName(event.target.value); setError('') }} disabled={busy || merging} />
      </label>
      <p className="settings-description">{t('Applies to every line in this speaker group.')}</p>
    </> : <label>{t('Transcript text')}
      <textarea className="settings-name-field transcript-text-field" rows={5} required maxLength={20_000} value={text} onChange={event => setText(event.target.value)} disabled={busy} />
    </label>}
    {(!editingGroup || choices.length > 0) && <div className="transcript-editor-field">
      <label htmlFor={speakerField}>{editingGroup ? t('Merge into') : t('Speaker group')}</label>
      <select id={speakerField} className="settings-select" disabled={busy} value={choice}
        onChange={event => { setChoice(event.target.value); setError('') }}>
        {editingGroup && <option value="">{t('Choose a speaker')}</option>}
        {choices.map(speaker => <option key={speaker ?? ''} value={speaker ?? ''}>{transcriptSpeaker({ ...line, speaker })}</option>)}
        {!editingGroup && <option value={NEW}>{t('New speaker group')}</option>}
      </select>
    </div>}
    {!editingGroup && choice === NEW && <label>{t('Speaker name')}
      <input className="settings-name-field" value={name} maxLength={60} required onChange={event => setName(event.target.value)} disabled={busy} />
    </label>}
    {error && <p className="settings-description" role="alert">{error}</p>}
    <div className="settings-row-actions">
      <button className="workspace-button" type="button" onClick={onClose} disabled={busy}>{t('Cancel')}</button>
      <button className="workspace-button primary" type="submit"
        disabled={busy || editingGroup && (!speaker || speaker === line.speaker)}>{merging ? t('Merge speakers') : t('Save')}</button>
    </div>
  </form>
}
