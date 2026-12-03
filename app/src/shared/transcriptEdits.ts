export type TranscriptEdit =
  | { kind: 'line'; segmentId: number; text: string; speaker: string | null }
  | { kind: 'rename' | 'merge'; segmentId: number; speaker: string }

export type TranscriptEditResult = 'saved' | 'unavailable' | 'invalid' | 'name-exists' | 'failed'
