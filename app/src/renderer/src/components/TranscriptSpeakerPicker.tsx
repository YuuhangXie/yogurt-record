import { useId, useState, type FormEvent, type KeyboardEvent } from 'react'
import { t } from '../../../shared/i18n'
import { transcriptSpeaker } from '../../../shared/transcript'
import type { Segment } from '../../../shared/types'
import type { TranscriptEdit } from '../../../shared/transcriptEdits'

const defaultSpeaker = ''

export function TranscriptSpeakerPicker({ line, choices, count, busy, onSave, onClose }: {
  line: Segment
  choices: Array<string | null>
  count: number
  busy: boolean
  onSave(edit: TranscriptEdit, confirmation: string): Promise<boolean>
  onClose(): void
}) {
  const inputId = useId()
  const [choice, setChoice] = useState<string>()
  const [mode, setMode] = useState<'pick' | 'rename' | 'new'>('pick')
  const [name, setName] = useState('')
  const previousSpeaker = line.speaker
  const visibleName = transcriptSpeaker(line)
  const target = choice === defaultSpeaker ? null : choice
  const namedTarget = typeof target === 'string'
  const caption = (speaker: string | null) => transcriptSpeaker({ ...line, speaker })
  const segmentId = line.id

  async function apply(kind: 'assign' | 'merge' | 'rename', speaker: string | null) {
    if (busy || (kind !== 'assign' && !speaker)) return
    const edit: TranscriptEdit = kind === 'assign' ? { kind, segmentId, speaker, previousSpeaker }
      : { kind, segmentId, speaker: speaker!, previousSpeaker, expectedCount: count }
    const confirmation = kind === 'rename' ? t('Speaker renamed to {speaker}', { speaker: caption(speaker) })
      : kind === 'merge' ? t('Moved {total} segments to {speaker}', { total: count, speaker: caption(speaker) })
      : t('Segment assigned to {speaker}', { speaker: caption(speaker) })
    if (await onSave(edit, confirmation)) onClose()
  }

  function submitName(event: FormEvent) {
    event.preventDefault()
    if (name.trim()) void apply(mode === 'rename' ? 'rename' : 'assign', name.trim())
  }

  function dismiss(event: KeyboardEvent) {
    if (event.key !== 'Escape' || event.nativeEvent.isComposing || busy) return
    event.stopPropagation()
    event.preventDefault()
    onClose()
  }

  return mode === 'pick' ? <div className="transcript-speaker-picker" role="group" aria-label={t('Change speaker')} onKeyDown={dismiss}>
    {choices.length > 0 && <>
      <label htmlFor={inputId}>{t('Assign to')}</label>
      <select id={inputId} className="settings-select" value={choice ?? ':pick'} disabled={busy}
        onChange={event => setChoice(event.target.value === ':pick' ? undefined : event.target.value)}>
        <option value=":pick">{t('Choose a speaker')}</option>
        {choices.map(speaker => <option key={speaker ?? defaultSpeaker} value={speaker ?? defaultSpeaker}>{caption(speaker)}</option>)}
      </select>
      <div className="transcript-review-actions">
        <button type="button" className="workspace-button primary" disabled={busy || target === undefined}
          onClick={() => { if (target !== undefined) void apply('assign', target) }}>{t('Only this segment')}</button>
        {count > 1 && <button type="button" className="workspace-button" disabled={busy || !namedTarget}
          onClick={() => { if (namedTarget) void apply('merge', target) }}>{t('Merge all {total} segments', { total: count })}</button>}
      </div>
    </>}
    <div className="transcript-review-actions">
      <button type="button" className="ghost-btn" disabled={busy} onClick={() => { setName(visibleName); setMode('rename') }}>{t('Rename speaker group')}</button>
      <button type="button" className="ghost-btn" disabled={busy} onClick={() => { setName(''); setMode('new') }}>{t('New speaker group')}</button>
      <button type="button" className="ghost-btn" disabled={busy} onClick={onClose}>{t('Close')}</button>
    </div>
  </div> : <form className="transcript-speaker-picker" onSubmit={submitName} onKeyDown={dismiss}
    aria-label={mode === 'rename' ? t('Rename speaker group') : t('New speaker group')}>
    <label htmlFor={inputId}>{t('Speaker name')}</label>
    <input id={inputId} className="settings-name-field" value={name} required maxLength={60} autoFocus onFocus={e => e.currentTarget.select()}
      disabled={busy} onChange={event => setName(event.target.value)} />
    <p className="settings-description">{mode === 'rename' ? t('Applies to every line in this speaker group.') : t('Only this segment')}</p>
    <div className="transcript-review-actions">
      <button className="workspace-button primary" type="submit" disabled={busy || !name.trim()}>{t('Save')}</button>
      <button className="ghost-btn" type="button" disabled={busy} onClick={() => setMode('pick')}>{t('Cancel')}</button>
    </div>
  </form>
}
