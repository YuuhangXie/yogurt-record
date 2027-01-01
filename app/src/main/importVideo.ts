import { type FileHandle, open, rm } from 'node:fs/promises'

/** Copy only from the descriptor the user picked. The renderer never supplies a path. */
export async function stageVideo(input: FileHandle, target: string, cancelled: () => boolean, matchMs?: number) {
  const before = await input.stat()
  if (!before.isFile() || before.size < 12 || before.size > 8 * 1024 ** 3) throw new Error('Invalid video size')
  const output = await open(target, 'wx', 0o600)
  try {
    try {
      const buffer = Buffer.allocUnsafe(2 ** 20)
      let offset = 0
      while (offset < before.size) {
        if (cancelled()) return false
        const { bytesRead } = await input.read(buffer, 0, Math.min(before.size - offset, buffer.length), offset)
        if (!bytesRead) throw new Error('Incomplete video')
        await output.writeFile(buffer.subarray(0, bytesRead))
        offset += bytesRead
      }
      const after = await input.stat()
      if (before.size !== after.size || before.mtimeMs !== after.mtimeMs) throw new Error('Video changed')
      await output.sync()
    } finally { await output.close() }
    const { Input, FilePathSource, MP4 } = await import('mediabunny')
    const media = new Input({ source: new FilePathSource(target), formats: [MP4] })
    try {
      // An audio-only MP4 remains a plain audio import.
      if (!await media.getPrimaryVideoTrack()) return false
      const audio = await media.getAudioTracks()
      if (audio.length !== 1) return false
      if (matchMs != null) {
        const ms = 1000 * await audio[0].computeDuration()
        if (!Number.isFinite(ms) || Math.abs(ms - matchMs) > 1500) return false
      }
      return !cancelled()
    } finally { media.dispose() }
  } catch (err) {
    await rm(target, { force: true })
    throw err
  }
}
