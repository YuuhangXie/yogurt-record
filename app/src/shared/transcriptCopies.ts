type TimedText = { track: string; speaker: string | null; startMs: number; endMs: number; text: string; hidden?: boolean }

/** Some ASR responses repeat a finalized phrase with different IDs. Older saves shifted copies by 1 ms. */
export function withoutTranscriptCopies<T extends TimedText>(lines: T[]): T[] {
  const kept: T[] = []
  const starts = new Map<string, number>()
  for (const line of lines) {
    const key = JSON.stringify([line.track, line.speaker, !!line.hidden, line.endMs, line.text.trim().replace(/\s+/gu, ' ')])
    const start = starts.get(key)
    if (start !== undefined && Math.abs(line.startMs - start) <= 40) continue
    starts.set(key, line.startMs)
    kept.push(line)
  }
  return kept
}
