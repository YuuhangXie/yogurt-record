import { useEffect, useRef, useState } from 'react'
import type { Segment } from '../../shared/types'
import type { TranscriptEdit, TranscriptEditResult } from '../../shared/transcriptEdits'
import { t } from '../../shared/i18n'

type Draft = { meetingId: string; segmentId: number; before: string; text: string }
type ReviewMessage = { text: string; error?: boolean }

export function useTranscriptReview(id: string, available: boolean) {
  const [editingId, setEditingId] = useState<string>()
  const [draft, setDraft] = useState<Draft | null>(null)
  const current = useRef<Draft | null>(null)
  const [undoable, setUndoable] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<ReviewMessage>()
  const writing = useRef(false)
  const textSave = useRef<Promise<boolean> | null>(null)
  const showing = useRef(id)
  showing.current = id
  const api = window.yogurt.transcript
  const updateDraft = (next: Draft | null) => { current.current = next; setDraft(next) }

  useEffect(() => {
    setUndoable(false)
    setMessage(undefined)
    if (!available) return
    let revision = 0
    const refresh = () => {
      const request = ++revision
      void api.canUndo(id).then(on => { if (request === revision) setUndoable(on) }).catch(() => {})
    }
    const off = api.onSpeakers(meetingId => { if (meetingId === id) refresh() })
    refresh()
    return () => { revision++; off() }
  }, [id, available, api])

  async function write(meetingId: string, apply: () => Promise<TranscriptEditResult>, confirmation: string): Promise<boolean> {
    if (writing.current) return false
    writing.current = true
    setBusy(true)
    setMessage(undefined)
    try {
      const result = await apply()
      if (showing.current === meetingId) {
        if (result === 'saved') setMessage({ text: confirmation })
        else setMessage({ error: true, text: result === 'name-exists'
          ? t('That speaker already exists. Use Merge speakers to combine the groups.')
          : result === 'conflict' ? t('The transcript has changed. Review the latest version before trying again.')
          : t('The transcript could not be edited. Try again.') })
        void api.canUndo(meetingId).then(on => { if (showing.current === meetingId) setUndoable(on) }).catch(() => {})
      }
      return result === 'saved'
    } catch {
      if (showing.current === meetingId) setMessage({ error: true, text: t('The transcript could not be edited. Try again.') })
      return false
    } finally {
      writing.current = false
      setBusy(false)
    }
  }

  function saveText(): Promise<boolean> {
    if (textSave.current) return textSave.current
    const line = current.current
    if (!line || line.text.trim() === line.before) return Promise.resolve(true)
    if (!line.text.trim()) {
      setMessage({ error: true, text: t('Enter transcript text before saving.') })
      return Promise.resolve(false)
    }
    const text = line.text.trim()
    const pending = write(line.meetingId, () => api.edit(line.meetingId, {
      kind: 'text', segmentId: line.segmentId, text, previousText: line.before,
    }), t('Transcript edit saved')).then(ok => {
      if (ok && current.current?.meetingId === line.meetingId && current.current.segmentId === line.segmentId) {
        updateDraft({ ...current.current, before: text })
      }
      return ok
    }).finally(() => { textSave.current = null })
    textSave.current = pending
    return pending
  }

  const saveRef = useRef(saveText)
  saveRef.current = saveText
  // Keyboard navigation may close the panel while its textarea still owns focus.
  useEffect(() => () => { void saveRef.current() }, [id])
  useEffect(() => {
    if (!available) void saveRef.current()
  }, [available])

  return {
    editing: editingId === id && available,
    draft: draft?.meetingId === id ? draft : null,
    busy,
    undoable,
    message,
    saveText,
    start() { setEditingId(id); setMessage(undefined) },
    async finish() {
      if (!await saveText()) return false
      updateDraft(null)
      setEditingId(undefined)
      return true
    },
    async editText(line: Pick<Segment, 'id' | 'text'>) {
      if (current.current?.meetingId === id && current.current.segmentId === line.id) return true
      if (!await saveText()) return false
      updateDraft({ meetingId: id, segmentId: line.id, before: line.text, text: line.text })
      return true
    },
    type(text: string) {
      if (current.current?.meetingId === id) current.current = { ...current.current, text }
    },
    cancelText() {
      if (textSave.current) return
      updateDraft(null)
      setMessage(undefined)
    },
    async changeSpeaker(edit: TranscriptEdit, confirmation: string) {
      if (!await saveText()) return false
      return write(id, () => api.edit(id, edit), confirmation)
    },
    async undo() {
      if (!await saveText()) return
      if (await write(id, () => api.undo(id), t('Transcript edit undone'))) updateDraft(null)
    },
  }
}
