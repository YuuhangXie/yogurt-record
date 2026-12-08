import { existsSync } from 'node:fs'
import { copyFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { app } from 'electron'
import { createWorker, OEM, type Worker } from 'tesseract.js'
import { clock } from '../shared/transcript'
import { SCREEN_FRAMES, SCREEN_RECORDING } from '../shared/screenRecording'

const localRequire = createRequire(import.meta.url)
const languages = ['eng', 'chi_sim']

async function languageFolder(cache: string): Promise<string> {
  if (app.isPackaged) return join(process.resourcesPath, 'screen-ocr')
  await mkdir(cache, { recursive: true })
  await Promise.all(languages.map(code => {
    const name = `${code}.traineddata.gz`
    return copyFile(localRequire.resolve(`@tesseract.js-data/${code}/4.0.0_best_int/${name}`), join(cache, name))
  }))
  return cache
}

/** OCR sampled frames using the bundled English and Chinese language files. */
export async function screenText(dir: string, cachePath: string, signal: AbortSignal): Promise<string> {
  if (!existsSync(join(dir, SCREEN_RECORDING))) return ''
  const framesDir = join(dir, SCREEN_FRAMES), cache = join(framesDir, 'text-v1.txt')
  const previous = await readFile(cache, 'utf8').catch(() => undefined)
  if (previous !== undefined) return previous
  const names = (await readdir(framesDir).catch((): string[] => []))
    .filter(name => /^\d{1,12}\.jpg$/.test(name)).sort((a, b) => parseInt(a) - parseInt(b))
  if (!names.length) return ''
  const limit = 12
  const sample = names.length <= limit ? names
    : Array.from({ length: limit }, (_, i) => names[Math.round(i * (names.length - 1) / (limit - 1))])
  const cancel = AbortSignal.any([signal, AbortSignal.timeout(60_000)])
  cancel.throwIfAborted()
  let stop: () => void = () => {}
  const timeLimit = new Promise<never>((_resolve, reject) => {
    stop = () => reject(cancel.reason)
    cancel.addEventListener('abort', stop, { once: true })
    if (cancel.aborted) stop()
  })
  // The same worker reads each frame, separately from the notes model.
  const pending = languageFolder(cachePath).then(langPath => createWorker(languages, OEM.LSTM_ONLY, {
    langPath, cacheMethod: 'none', errorHandler: () => {},
  }))
  let worker: Worker | undefined, complete = false
  const results = new Map<string, string>()
  try {
    worker = await Promise.race([pending, timeLimit])
    for (const name of sample) {
      const { data } = await Promise.race([worker.recognize(join(framesDir, name)), timeLimit])
      const text = data.text.replace(/\s+/g, ' ').trim().slice(0, 360)
      if (data.confidence >= 45 && text.length >= 4 && !results.has(text)) results.set(text, clock(parseInt(name)))
    }
    complete = true
  } catch (error) {
    signal.throwIfAborted()
    console.warn('Screen text recognition could not complete', (error as Error).name)
  } finally {
    cancel.removeEventListener('abort', stop)
    if (worker) await worker.terminate().catch(() => {})
    else void pending.then(value => value.terminate()).catch(() => {})
  }
  const text = [...results].map(([line, time]) => '[' + time + '] ' + line).join('\n').slice(0, 3000)
  if (complete) await writeFile(cache, text).catch(() => {})
  return text
}
