export type TranscriptEdit =
  | { kind: 'line'; segmentId: number; text: string; speaker: string | null }
  | { kind: 'text'; segmentId: number; text: string; previousText: string }
  | { kind: 'assign'; segmentId: number; speaker: string | null; previousSpeaker: string | null }
  | { kind: 'new'; segmentId: number; speaker: string; previousSpeaker: string | null }
  | { kind: 'rename' | 'merge'; segmentId: number; speaker: string; previousSpeaker?: string | null; expectedCount?: number }

export type TranscriptEditResult = 'saved' | 'unavailable' | 'invalid' | 'name-exists' | 'conflict' | 'failed'

export const MAX_EXPECTED_SPEAKERS = 100
export function validSpeakerCount(value: unknown): value is number | null {
  return value === null || (typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= MAX_EXPECTED_SPEAKERS)
}

export type RegroupLine = { id: number; before: string | null; after: string }
export type GroupPreview = {
  token: number
  changes: RegroupLine[]
  groups: number
  protectedLines: number
  uncertain: number
  unresolved: number[]
}
export type RegroupResult = GroupPreview | 'busy' | 'missing-model' | 'missing-audio' | 'changed' | 'failed'
