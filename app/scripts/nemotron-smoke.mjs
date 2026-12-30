import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import model from '../src/main/voices/nemotron-model.json' with { type: 'json' }

const [resources, cache] = process.argv.slice(2)
if (!resources || !cache) throw new Error('Usage: node nemotron-smoke.mjs RESOURCES MODEL_CACHE')
const exe = join(resources, 'bin', 'nemotron', 'bin', process.platform === 'win32' ? 'nemo-speech.exe' : 'nemo-speech')
if (!existsSync(exe)) throw new Error(`Missing Nemotron executable: ${exe}`)
const path = join(cache, 'Nemotron-3-Diarization.q8_0.gguf')
const verified = bytes => bytes.length === model.bytes && createHash('sha256').update(bytes).digest('hex') === model.sha256
const cached = await readFile(path).catch(() => undefined)
if (!cached || !verified(cached)) {
  const response = await fetch(model.url, { signal: AbortSignal.timeout(120_000) })
  if (!response.ok) throw new Error(`Nemotron model download failed: ${response.status}`)
  const bytes = Buffer.from(await response.arrayBuffer())
  if (!verified(bytes)) throw new Error('Nemotron model checksum or size mismatch')
  await mkdir(cache, { recursive: true })
  await writeFile(path, bytes)
}

const audio = fileURLToPath(new URL('../resources/speed/clip.wav', import.meta.url))
for (const flags of [[], ['--onset', '0.45', '--offset', '0.35', '--min-duration-on', '0.15']]) {
  const result = spawnSync(exe, ['diarize', audio, '--model', path, '--device', 'cpu', '--preset', 'v3-streaming', ...flags, '--format', 'json'],
    { encoding: 'utf8', timeout: 120_000, windowsHide: true })
  if (result.status !== 0) throw new Error(result.error?.message ?? result.stderr)
  const { segments } = JSON.parse(result.stdout)
  if (!Array.isArray(segments) || !segments.length || segments.some(s => !Number.isInteger(s.speaker) || !(s.start >= 0 && s.end > s.start))) {
    throw new Error('Nemotron did not return valid speaker segments')
  }
  console.log(`Nemotron diarized the speech fixture into ${segments.length} timed segments.`)
}
