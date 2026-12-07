import { existsSync } from 'node:fs'
import { rename, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { SCREEN_PLAYBACK, SCREEN_RECORDING } from '../shared/screenRecording'

/** MediaRecorder writes a stream without a duration or seek index. Copy encoded packets into an indexed WebM. */
export async function prepareScreenPlayback(dir: string): Promise<string> {
  const source = join(dir, SCREEN_RECORDING), target = join(dir, SCREEN_PLAYBACK)
  if (!existsSync(source)) return source
  if (existsSync(target)) return target
  const partial = target + '.part'
  const { Input, Output, FilePathSource, FilePathTarget, WEBM, WebMOutputFormat, EncodedPacketSink, EncodedVideoPacketSource } = await import('mediabunny')
  const input = new Input({ source: new FilePathSource(source), formats: [WEBM] })
  const output = new Output({ target: new FilePathTarget(partial), format: new WebMOutputFormat() })
  try {
    const video = await input.getPrimaryVideoTrack()
    const codec = await video?.getCodec()
    const decoderConfig = await video?.getDecoderConfig()
    if (!video || !codec || !decoderConfig) return source
    const packets = new EncodedVideoPacketSource(codec)
    output.addVideoTrack(packets)
    await output.start()
    let first = true
    for await (const packet of new EncodedPacketSink(video).packets()) {
      await packets.add(packet, first ? { decoderConfig } : undefined)
      first = false
    }
    await output.finalize()
    if (first) return source
    await rename(partial, target)
    return target
  } catch (error) {
    await output.cancel().catch(() => {})
    console.warn('Could not index screen recording for playback', (error as Error).name)
    return source
  } finally {
    input.dispose()
    await rm(partial, { force: true })
  }
}
