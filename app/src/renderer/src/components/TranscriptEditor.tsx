import { useId, useState, type FormEvent } from 'react'
import { t } from '../../../shared/i18n'
import { transcriptSpeaker } from '../../../shared/transcript'
import type { TranscriptEdit, TranscriptEditResult } from '../../../shared/transcriptEdits'
import type { Segment } from '../../../shared/types'

const NEW = ':new'

export function TranscriptEditor({ line, speakers, onSave, onClose }: {
  line: Segment
  speakers: Array<string | null>
  onSave: (edit: TranscriptEdit) => Promise<TranscriptEditResult>
  onClose: () => void
}) {
  const formId = useId()
  const [kind, setKind] = useState<TranscriptEdit['kind']>('line')
  const [text, setText] = useState(line.text)
  const [choice, setChoice] = useState(line.speaker ?? '')
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const choices = kind === 'merge' ? speakers.filter(speaker => speaker != null && speaker !== line.speaker) : speakers

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    const speaker = (kind === 'rename' || choice === NEW ? name.trim() : choice) || null
    try {
      const segmentId = line.id
      const result = kind === 'line'
        ? await onSave({ kind, segmentId, speaker, text })
        : speaker ? await onSave({ kind, segmentId, speaker }) : 'invalid'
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

  return <form className="transcript-editor" aria-label={t('Edit transcript')} onSubmit={event => void submit(event)}>
    <div className="transcript-editor-field">
      <label htmlFor={`${formId}-action`}>{t('Edit transcript')}</label>
      <select id={`${formId}-action`} autoFocus className="settings-select" value={kind} disabled={busy} onChange={event => {
        const mode = event.target.value as TranscriptEdit['kind']
        setKind(mode)
        setChoice(mode === 'merge' ? '' : line.speaker ?? '')
        setName('')
        setError('')
      }}>
        <option value="line">{t('Edit this line')}</option>
        <option value="rename">{t('Rename speaker group')}</option>
        <option value="merge">{t('Merge speakers')}</option>
      </select>
    </div>
    {kind !== 'line' && <p className="settings-description">{t('Speaker group')}{' · '}{transcriptSpeaker(line)}</p>}
    {kind === 'line' && <label>{t('Transcript text')}
      <textarea className="settings-name-field" rows={3} required maxLength={20_000} value={text} onChange={event => setText(event.target.value)} disabled={busy} />
    </label>}
    {kind !== 'rename' && <div className="transcript-editor-field">
      <label htmlFor={`${formId}-speaker`}>{kind === 'merge' ? t('Merge into') : t('Speaker group')}</label>
      <select id={`${formId}-speaker`} className="settings-select" required={kind === 'merge'} disabled={busy} value={choice} onChange={event => setChoice(event.target.value)}>
        {kind === 'merge' && <option value="">{t('Choose a speaker')}</option>}
        {choices.map(speaker => <option key={speaker ?? ''} value={speaker ?? ''}>{transcriptSpeaker({ ...line, speaker })}</option>)}
        {kind === 'line' && <option value={NEW}>{t('New speaker group')}</option>}
      </select>
    </div>}
    {(kind === 'rename' || (kind === 'line' && choice === NEW)) && <label>{t('Speaker name')}
      <input className="settings-name-field" value={name} maxLength={60} required onChange={event => setName(event.target.value)} disabled={busy} />
    </label>}
    {error && <p className="settings-description" role="alert">{error}</p>}
    <div className="settings-row-actions">
      <button className="workspace-button" type="button" onClick={onClose} disabled={busy}>{t('Cancel')}</button>
      <button className="workspace-button primary" type="submit" disabled={busy}>{t('Save')}</button>
    </div>
  </form>
}
