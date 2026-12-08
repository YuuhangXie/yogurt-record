import type { Segment } from './store'
import { oneEdit } from '../shared/searchQuery'
import { withoutTranscriptCopies } from '../shared/transcriptCopies'

export type Correction = { segment_id: number; original_text: string; replacement: string | null; speaker_set: number; speaker: string | null }
type Line = Omit<Segment, 'id'>
type Entry = { line: Line; edit?: Correction }
type Edited = Entry & { edit: Correction }
type Cut = { index: number; from: number; to: number }

const textKey = (text: string) => text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}\p{M}]/gu, '')

/** A cut between complete segments. Overlapping utterances must stay together. */
function cuts(lines: Line[]): Cut[] {
  const result: Cut[] = []
  let end = -Infinity
  for (const [index, line] of lines.entries()) {
    if (end <= line.startMs) result.push({ index, from: end, to: line.startMs })
    end = Math.max(end, line.endMs)
  }
  result.push({ index: lines.length, from: end, to: Infinity })
  return result
}

function samePassage(old: Edited, next: Line, text: string): boolean {
  const overlap = Math.min(old.line.endMs, next.endMs) - Math.max(old.line.startMs, next.startMs)
  if (!text || overlap <= 0 || overlap * 2 < Math.max(old.line.endMs - old.line.startMs, next.endMs - next.startMs)) return false
  return text === textKey(old.edit.original_text) || text === textKey(old.line.text)
}

function nearPassage(old: Edited, next: Line, key: string): boolean {
  const original = textKey(old.edit.original_text)
  const overlap = Math.min(old.line.endMs, next.endMs) - Math.max(old.line.startMs, next.startMs)
  return original.length >= 8 && overlap > 0
    && overlap >= 0.75 * Math.max(old.line.endMs - old.line.startMs, next.endMs - next.startMs)
    && oneEdit(original, key)
}

function transfer(edit: Correction, line: Line): Entry {
  return { line, edit: { ...edit, original_text: line.text } }
}

/** Apply edits only to unambiguous matches. A split can carry a speaker edit across its constituent lines. */
function migrate(old: Entry[], next: Line[]): Entry[] | undefined {
  const edited = old.filter((entry): entry is Edited => !!entry.edit)
  const result: Entry[] = next.map(line => ({ line }))
  if (!edited.length) return result
  const keys = next.map(line => textKey(line.text))
  const byText = new Map<string, number[]>()
  for (const [index, key] of keys.entries()) {
    const indexes = byText.get(key) ?? []
    indexes.push(index)
    byText.set(key, indexes)
  }
  for (const entry of edited) {
    const edit = entry.edit
    const possible = [...new Set([textKey(edit.original_text), textKey(entry.line.text)])]
      .flatMap(key => byText.get(key) ?? []).filter(index => samePassage(entry, next[index], keys[index]))
    if (possible.length === 1 && !result[possible[0]].edit) {
      result[possible[0]] = transfer(edit, next[possible[0]])
    } else if (old.length === 1 && next.length === 1 && nearPassage(entry, next[0], keys[0])) {
      return [transfer(edit, next[0])]
    } else {
      if (old.length !== 1 || next.length <= 1) return
      const joined = { ...next[0], endMs: next.reduce((end, line) => Math.max(end, line.endMs), next[0].endMs),
        text: next.map(line => line.text).join(' ') }
      if (!samePassage(entry, joined, keys.join(''))) return
      if (edit.replacement === null) return next.map(line => transfer(edit, line))
      if (edit.speaker_set || next.every(line => line.speaker === joined.speaker)) return [transfer(edit, joined)]
      return
    }
  }
  return result
}

export function reconcileTranscript(previous: Entry[], draft: Line[]) {
  const entries: Entry[] = []
  let retainedEdits = 0
  const ordered = (a: Line, b: Line) => a.startMs - b.startMs
  for (const track of ['me', 'them'] as const) {
    for (const hidden of [false, true]) {
      const old = previous.filter(entry => entry.line.track === track && !!entry.line.hidden === hidden)
      const incoming = draft.filter(line => line.track === track && !!line.hidden === hidden)
      if (!old.some(entry => entry.edit)) {
        for (const line of incoming) entries.push({ line })
        continue
      }
      if (!incoming.length) {
        for (const entry of old) entries.push(entry)
        if (!hidden) retainedEdits += old.filter(entry => entry.edit).length
        continue
      }
      old.sort((a, b) => ordered(a.line, b.line))
      const next = withoutTranscriptCopies(incoming.sort(ordered))
      const oldCuts = cuts(old.map(entry => entry.line)), newCuts = cuts(next)
      let oldStart = 0, newStart = 0, left = 0, right = 0
      while (left < oldCuts.length && right < newCuts.length) {
        const a = oldCuts[left], b = newCuts[right]
        // A common boundary lets unrelated regions finish even if one passage needs to keep the old wording.
        if (Math.max(a.from, b.from) <= Math.min(a.to, b.to)) {
          const before = old.slice(oldStart, a.index), after = next.slice(newStart, b.index)
          const restored = migrate(before, after)
          for (const entry of restored ?? before) entries.push(entry)
          if (!restored && !hidden) retainedEdits += before.filter(entry => entry.edit).length
          oldStart = a.index
          newStart = b.index
        }
        if (a.to <= b.to) left++
        if (b.to <= a.to) right++
      }
    }
  }
  return { entries, retainedEdits }
}
