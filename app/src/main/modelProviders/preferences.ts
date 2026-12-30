import { MODEL_DEFAULTS, type ModelTask, type ProviderInput, type ProviderPreference, type ProviderPreferences, type ProviderResult } from '../../shared/modelProviders'
import { loadSettings, updateSettings } from '../settings'
import { isLocalSecret, localSecrets } from '../localSecrets'

export type StoredProvider = Omit<ProviderPreference, 'hasKey' | 'needsKey'> & { sealedKey?: string }
export type ExternalModel = { endpoint: string; model: string; apiKey?: string; liveModel?: string; fileModel?: string }

export class ProviderError extends Error {
  constructor(readonly reason: Extract<ProviderResult, { ok: false }>['error'], readonly status?: number) {
    super(`External model: ${reason}${status == null ? '' : ` (HTTP ${status})`}`)
  }
}

/** Configuration comes from an explicit Settings action; reject embedded credentials and redirects. */
function normalize(input: ProviderInput, task: ModelTask) {
  const endpoint = typeof input.endpoint === 'string' ? input.endpoint.trim() : ''
  const model = typeof input.model === 'string' ? input.model.trim() : ''
  const liveModel = task === 'transcription' ? input.liveModel?.trim() || undefined : undefined
  const fileModel = task === 'transcription' ? input.fileModel?.trim() || undefined : undefined
  if (endpoint.length > 500 || [model, liveModel, fileModel].some(name => name !== undefined && !/^[\w.:/\-]{1,150}$/.test(name))) throw new ProviderError('invalid')
  let url: URL
  try { url = new URL(endpoint) } catch { throw new ProviderError('invalid') }
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  if (url.username || url.password || url.search || url.hash || (url.protocol !== 'https:' && !(task !== 'transcription' && local && url.protocol === 'http:'))) throw new ProviderError('invalid')
  return { endpoint: url.href.replace(/\/+$/, ''), model, ...(liveModel && { liveModel }), ...(fileModel && { fileModel }) }
}

export function modelPreferences(file: string) {
  const secrets = localSecrets(file)
  const stored = (task: ModelTask) => loadSettings(file).modelProviders?.[task]
  const open = (sealed: string) => {
    try { return secrets.open(sealed) } catch { throw new ProviderError('api-key-required') }
  }
  const get = (task: ModelTask): ProviderPreference => {
    const saved = stored(task)
    const hasKey = isLocalSecret(saved?.sealedKey)
    return { ...MODEL_DEFAULTS[task], mode: 'local', ...(saved ? { endpoint: saved.endpoint, model: saved.model, mode: saved.mode, ...(saved.liveModel && { liveModel: saved.liveModel }), ...(saved.fileModel && { fileModel: saved.fileModel }) } : {}),
      hasKey, ...(saved?.sealedKey && !hasKey && { needsKey: true }) }
  }
  const model = (task: ModelTask, input?: ProviderInput): ExternalModel => {
    const previous = stored(task)
    const value = input ?? previous
    if (value?.mode !== 'external') throw new ProviderError('invalid')
    const checked = normalize(value, task)
    const apiKey = input?.apiKey?.trim() || (previous?.sealedKey && previous.endpoint === checked.endpoint ? open(previous.sealedKey) : undefined)
    if (apiKey && (!/^[\x21-\x7e]{1,4096}$/.test(apiKey))) throw new ProviderError('invalid')
    if (task === 'transcription' && !apiKey) throw new ProviderError('invalid')
    return { ...checked, apiKey }
  }
  return {
    get: (): ProviderPreferences => ({ transcription: get('transcription'), summary: get('summary'), ask: get('ask') }),
    external: (task: ModelTask): ExternalModel | undefined => stored(task)?.mode === 'external' ? model(task) : undefined,
    candidate: model,
    save(task: ModelTask, input: ProviderInput) {
      const old = stored(task)
      let next: StoredProvider
      if (input.mode === 'local') next = { ...MODEL_DEFAULTS[task], ...old, mode: 'local' }
      else {
        const configuration = normalize(input, task)
        const { endpoint } = configuration
        const apiKey = input.apiKey?.trim()
        if (apiKey && !/^[\x21-\x7e]{1,4096}$/.test(apiKey)) throw new ProviderError('invalid')
        let sealedKey = old?.endpoint === endpoint ? old.sealedKey : undefined
        if (apiKey) {
          try { sealedKey = secrets.seal(apiKey) } catch { throw new ProviderError('storage') }
        } else if (sealedKey) open(sealedKey)
        if (task === 'transcription' && !sealedKey) throw new ProviderError('invalid')
        next = { ...configuration, mode: 'external', sealedKey }
      }
      updateSettings(file, { modelProviders: { ...loadSettings(file).modelProviders, [task]: next } })
    },
  }
}
