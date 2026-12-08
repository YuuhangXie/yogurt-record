import { expect, it } from 'vitest'
import { mergeBackup } from '../src/main/backup'
import { openStore, TranscriptCorrectionConflict } from '../src/main/store'

it('persists speaker edits and text through backup and a matching retranscription, preserving the old result on a conflict', () => {
  const source = openStore(':memory:')
  const target = openStore(':memory:')
  try {
    const base = { title: 'Review', startedAt: 1, endedAt: 6000, eventId: null, app: null, attendees: [], state: 'done' as const }
    const { id } = source.createMeeting(base)
    const lines = [
      { meetingId: id, track: 'them' as const, startMs: 0, endMs: 900, text: '今天 review。', speaker: 'Speaker 1' },
      { meetingId: id, track: 'them' as const, startMs: 1000, endMs: 2200, text: 'I will update it.', speaker: 'Speaker 2' },
      { meetingId: id, track: 'them' as const, startMs: 3000, endMs: 3800, text: '收到。', speaker: 'Speaker 3' },
      { meetingId: id, track: 'me' as const, startMs: 4500, endMs: 5200, text: '好。', speaker: 'Speaker 1' },
    ]
    source.addSegments(lines)
    const [first, second, third] = source.segments(id)
    expect(source.editTranscript(id, { kind: 'rename', segmentId: first.id, speaker: 'Speaker 2' })).toBe('name-exists')
    expect(source.editTranscript(id, { kind: 'rename', segmentId: first.id, speaker: '林' })).toBe('saved')
    expect(source.editTranscript(id, { kind: 'merge', segmentId: second.id, speaker: '林' })).toBe('saved')
    expect(source.editTranscript(id, { kind: 'line', segmentId: third.id, text: '收到，quarterly roadmap。', speaker: '周' })).toBe('saved')
    source.setSegmentSpeakers([{ id: third.id, speaker: 'Speaker 5' }])
    expect(source.segments(id).map(line => line.speaker)).toEqual(['林', '林', '周', 'Speaker 1'])
    expect(source.search('quarterly roadmap', 5)).toHaveLength(1)

    const other = target.createMeeting({ ...base, title: 'Earlier note' })
    target.addSegments([{ ...lines[0], meetingId: other.id }])
    mergeBackup(target.db, source.db)
    expect(target.segments(id).map(line => [line.text, line.speaker])).toEqual(source.segments(id).map(line => [line.text, line.speaker]))
    target.beginTranscriptionReplacement(id)
    target.commitTranscriptionDraft(id, lines.map(line => ({ ...line, startMs: line.startMs + 40, speaker: 'Speaker 9' })))
    expect(target.meeting(id)?.externalTranscription).toBe(true)
    expect(target.segments(id).map(line => line.speaker)).toEqual(['林', '林', '周', 'Speaker 9'])
    expect(target.segments(id)[2].text).toBe('收到，quarterly roadmap。')
    const corrected = target.segments(id)
    target.beginTranscriptionReplacement(id)
    target.addTranscriptionDraft(id, [{ ...lines[0], text: 'Unrelated audio' }])
    expect(() => target.commitTranscriptionDraft(id)).toThrow(TranscriptCorrectionConflict)
    expect(target.segments(id)).toEqual(corrected)
  } finally {
    target.close()
    source.close()
  }
})

it('keeps text and speaker edits independent and undoes a group merge without moving the existing destination lines', () => {
  const store = openStore(':memory:')
  try {
    const { id } = store.createMeeting({ title: 'Review', startedAt: 1, endedAt: 5000, eventId: null, app: null, attendees: [], state: 'done' })
    const segment = (startMs: number, text: string, speaker: string) =>
      ({ meetingId: id, track: 'them' as const, startMs, endMs: startMs + 400, text, speaker })
    store.addSegments([segment(0, '转录词', 'Speaker 8'), segment(600, '同一个人。', 'Speaker 8'), segment(1200, '已经正确。', '林')])
    const [first, second] = store.segments(id)
    const read = () => store.segments(id).map(line => [line.startMs, line.text, line.speaker])
    const merge = { kind: 'merge' as const, segmentId: first.id, speaker: '林', previousSpeaker: 'Speaker 8', expectedCount: 2 }

    expect(store.editTranscript(id, { kind: 'text', segmentId: first.id, previousText: '转录词', text: '纠正词' })).toBe('saved')
    expect(store.editTranscript(id, { kind: 'new', segmentId: second.id, previousSpeaker: 'Speaker 8', speaker: '林' })).toBe('name-exists')
    expect(store.editTranscript(id, { kind: 'assign', segmentId: second.id, previousSpeaker: 'Speaker 8', speaker: '周' })).toBe('saved')
    expect(store.editTranscript(id, merge)).toBe('conflict')
    expect(store.undoTranscriptEdit(id)).toBe('saved')
    expect(store.editTranscript(id, merge)).toBe('saved')
    expect(read()).toEqual([[0, '纠正词', '林'], [600, '同一个人。', '林'], [1200, '已经正确。', '林']])
    expect(store.undoTranscriptEdit(id)).toBe('saved')
    expect(read()).toEqual([[0, '纠正词', 'Speaker 8'], [600, '同一个人。', 'Speaker 8'], [1200, '已经正确。', '林']])
    expect(store.undoTranscriptEdit(id)).toBe('saved')
    expect(store.search('纠正词', 5)).toHaveLength(0)
    expect(store.canUndoTranscript(id)).toBe(false)
  } finally { store.close() }
})
