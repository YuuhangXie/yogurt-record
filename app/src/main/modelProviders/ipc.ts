import { ipcMain, safeStorage, type BrowserWindow } from 'electron'
import { clipStart } from '../asr/speedCheck'
import { wavBytes } from '../asr/transcribe'
import type { ModelTask, ProviderInput, ProviderResult, SpeechScenario } from '../../shared/modelProviders'
import { modelPreferences, ProviderError } from './preferences'
import { externalSummary } from './summary'
import { cloudSpeech } from './transcription'
import { probeRealtime } from './realtime'
import { temporaryAudio, transcribeFileUrl } from './fileTranscription'

function taskOf(value: unknown): ModelTask {
  if (value !== 'transcription' && value !== 'summary') throw new ProviderError('invalid')
  return value
}

function inputOf(value: unknown): ProviderInput {
  const input = value as Partial<ProviderInput> | undefined
  if (!input || (input.mode !== 'local' && input.mode !== 'external') || typeof input.endpoint !== 'string' || typeof input.model !== 'string' || (input.apiKey !== undefined && typeof input.apiKey !== 'string')) throw new ProviderError('invalid')
  if ((input.liveModel !== undefined && typeof input.liveModel !== 'string') || (input.fileModel !== undefined && typeof input.fileModel !== 'string')) throw new ProviderError('invalid')
  return { mode: input.mode, endpoint: input.endpoint, model: input.model, apiKey: input.apiKey, liveModel: input.liveModel, fileModel: input.fileModel }
}

async function result(run: () => void | Promise<void>): Promise<ProviderResult> {
  try { await run(); return { ok: true } }
  catch (error) { return { ok: false, error: error instanceof ProviderError ? error.reason : 'invalid' } }
}

export function hookModelProviders(file: string, window: () => BrowserWindow | null | undefined, changed: () => void) {
  const ready = () => safeStorage.isEncryptionAvailable() && (process.platform !== 'linux' || safeStorage.getSelectedStorageBackend() !== 'basic_text')
  const fail = () => { throw new ProviderError('keychain') }
  const prefs = modelPreferences(file, {
    seal: key => { if (!ready()) return fail(); try { return safeStorage.encryptString(key).toString('base64') } catch { return fail() } },
    open: sealed => { if (!ready()) return fail(); try { return safeStorage.decryptString(Buffer.from(sealed, 'base64')) } catch { return fail() } },
  })
  const trusted = (event: Electron.IpcMainInvokeEvent) => {
    if (event.sender !== window()?.webContents) throw new ProviderError('invalid')
  }
  ipcMain.handle('model-providers:get', event => { trusted(event); return prefs.get() })
  ipcMain.handle('model-providers:save', (event, task: unknown, input: unknown) => result(() => {
    trusted(event)
    prefs.save(taskOf(task), inputOf(input))
    changed()
  }))
  ipcMain.handle('model-providers:test', async (event, task: unknown, input: unknown) => {
    let scenario: SpeechScenario | undefined
    const checked = await result(async () => {
      trusted(event)
      const selected = taskOf(task)
      const model = prefs.candidate(selected, inputOf(input))
      if (selected === 'summary') { await externalSummary(model).chat('Reply with OK.', () => {}, { maxTokens: 24 }); return }
      const sample = clipStart()
      if (!sample) throw new ProviderError('test-sample')
      scenario = 'short'
      if (!(await cloudSpeech(model, sample, true)).length) throw new ProviderError('test-no-speech')
      if (model.liveModel) { scenario = 'live'; await probeRealtime(model, sample) }
      if (model.fileModel) {
        scenario = 'long'
        const signal = AbortSignal.timeout(90_000)
        const url = await temporaryAudio(model, new Blob([new Uint8Array(wavBytes(sample))]), '.wav', signal)
        const transcript = await transcribeFileUrl(model, url, true, undefined, signal)
        if (!transcript.transcripts?.some(t => t.sentences?.some(s => s.text?.trim()))) throw new ProviderError('test-no-speech')
      }
    })
    return checked.ok ? checked : { ...checked, scenario }
  })
  return prefs
}
