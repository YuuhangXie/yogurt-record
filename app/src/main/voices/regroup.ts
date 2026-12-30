import { micBlank } from '../../shared/micVoice'
import type { GroupPreview } from '../../shared/transcriptEdits'
import { LABEL, unnamed, voiceOfLines, type NamedLine } from './assign'
import type { VoiceTurn } from './run'

export const canGroup = (speaker: string | null, room: boolean) =>
  unnamed(speaker) || (room && micBlank(speaker)) || LABEL.test(speaker ?? '')

/**
 * Match groups by time on the original transcript. Keep labels stable between runs.
 * A head count caps suggested groups. Never fold unmatched voices into a different
 * person to reach that count or turn an ambiguous human label into a new name.
 */
export function regroup(lines: NamedLine[], turns: VoiceTurn[], fixed: Set<number>, room: boolean,
  limit: number | null): Omit<GroupPreview, 'token'> {
  const pinned = lines.filter(l => fixed.has(l.id) || !canGroup(l.speaker, room))
  const locked = new Set(pinned.map(l => l.id))
  const at = voiceOfLines(lines, turns)
  const anchored = new Map<number, Set<string>>()
  const human = new Set<string>()
  for (const l of pinned) {
    if (!l.speaker || unnamed(l.speaker) || (room && micBlank(l.speaker))) continue
    human.add(l.speaker)
    const v = at.get(l.id)
    if (v == null) continue
    const names = anchored.get(v) ?? new Set<string>()
    names.add(l.speaker)
    anchored.set(v, names)
  }
  // When only one person is requested this is an explicit merge, still subject to review.
  if (limit === 1 && human.size <= 1) {
    const name = [...human][0] ?? 'Speaker 1'
    const changes = lines.filter(l => !locked.has(l.id) && l.speaker !== name).map(l => ({ id: l.id, before: l.speaker, after: name }))
    return { changes, groups: 1, protectedLines: locked.size, uncertain: 0, unresolved: [] }
  }
  const groups = new Map<number, Map<string, number>>()
  const duration = new Map<number, number>()
  for (const l of lines) {
    const v = at.get(l.id)
    if (v == null) continue
    const d = Math.max(1, l.endMs - l.startMs)
    duration.set(v, (duration.get(v) ?? 0) + d)
    if (locked.has(l.id) || !l.speaker || !LABEL.test(l.speaker)) continue
    const scores = groups.get(v) ?? new Map<string, number>()
    scores.set(l.speaker, (scores.get(l.speaker) ?? 0) + d)
    groups.set(v, scores)
  }
  const used = new Set(human)
  const assigned = new Map<number, string>()
  let next = 1
  for (const [v] of [...duration].sort((a, b) => b[1] - a[1])) {
    const names = anchored.get(v)
    if (names?.size) {
      if (names.size === 1) assigned.set(v, [...names][0])
      continue
    }
    if (limit != null && used.size >= limit) continue
    const previous = [...(groups.get(v) ?? [])].filter(([name]) => !used.has(name)).sort((a, b) => b[1] - a[1])
    while (used.has('Speaker ' + next)) next++
    const name = previous[0]?.[0] ?? 'Speaker ' + next
    used.add(name)
    assigned.set(v, name)
  }
  const unresolved: number[] = []
  const changes = lines.flatMap(l => {
    if (locked.has(l.id)) return []
    const v = at.get(l.id)
    const name = v == null ? undefined : assigned.get(v)
    if (!name) { unresolved.push(l.id); return [] }
    return name === l.speaker ? [] : [{ id: l.id, before: l.speaker, after: name }]
  })
  return { changes, groups: used.size, protectedLines: locked.size, uncertain: unresolved.length, unresolved }
}
