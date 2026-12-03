export type TranscriptEdit =
  | { kind: 'line'; segmentId: number; text: string; speaker: string | null }
  | { kind: 'rename' | 'merge'; segmentId: number; speaker: string }

export type TranscriptEditResult = 'saved' | 'unavailable' | 'invalid' | 'name-exists' | 'failed'

export const MAX_EXPECTED_SPEAKERS = 100
export function validSpeakerCount(value: unknown): value is number | null {
  return value === null || (typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= MAX_EXPECTED_SPEAKERS)
}
