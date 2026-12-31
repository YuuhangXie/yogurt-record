export type ModelTask = 'transcription' | 'summary' | 'ask'

export type ProviderPreference = {
  mode: 'local' | 'external'
  endpoint: string
  model: string
  liveModel?: string
  fileModel?: string
  hasKey: boolean
  needsKey?: boolean
}

export type ProviderInput = Omit<ProviderPreference, 'hasKey' | 'needsKey'> & { apiKey?: string }
export type ProviderPreferences = Record<ModelTask, ProviderPreference>
export type SpeechScenario = 'live' | 'short' | 'long'
export type ProviderFailure = 'invalid' | 'api-key-required' | 'storage' | 'authentication' | 'unreachable' | 'unsupported' | 'test-sample' | 'test-no-speech' | 'output-limit' | 'empty-response'
export type ProviderResult = { ok: true } | { ok: false; scenario?: SpeechScenario; error: ProviderFailure }

export const QWEN_LIVE_MODEL = 'qwen-audio-3.1-asr-flash-streaming'
export const QWEN_FILE_MODEL = 'qwen-audio-3.1-asr-flash-filetrans'

export const MODEL_DEFAULTS = {
  transcription: { endpoint: '', model: 'qwen-audio-3.1-asr-flash' },
  ask: { endpoint: 'https://api.openai.com/v1', model: '' },
  summary: { endpoint: 'https://api.openai.com/v1', model: '' },
} satisfies Record<ModelTask, { endpoint: string; model: string }>
