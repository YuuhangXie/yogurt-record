import { useEffect, useId, useState } from 'react'
import { t } from '../../../shared/i18n'
import { MODEL_DEFAULTS, type ModelTask, type ProviderInput, type ProviderPreference, type ProviderPreferences, type ProviderResult } from '../../../shared/modelProviders'

function message(result: ProviderResult, test: boolean): string {
  if (result.ok) return test ? t('Connection succeeded.') : t('Model preference saved.')
  if (result.error === 'keychain') return t('Unlock your system keychain or re-enter the API key.')
  if (result.error === 'authentication') return t('The provider rejected the API key. Check the key and endpoint.')
  if (result.error === 'unreachable') return t('The provider could not be reached. Check the endpoint and try again.')
  if (result.error === 'test-sample') return t('The speech test audio is missing from this app build.')
  if (result.error === 'test-no-speech') return t('The API responded without speech for the test sample.')
  if (result.error === 'unsupported') return t('The provider did not accept this model or request.')
  return t('Enter a valid endpoint, model ID and any required API key.')
}

function ProviderEditor({ task, saved, onSaved }: { task: ModelTask; saved: ProviderPreference; onSaved: (prefs: ProviderPreferences) => void }) {
  const id = useId()
  const [input, setInput] = useState<ProviderInput>(() => ({ mode: saved.mode, endpoint: saved.endpoint, model: saved.model }))
  const [running, setRunning] = useState<'test' | 'save' | null>(null)
  const [feedback, setFeedback] = useState<{ text: string; ok: boolean } | null>(null)
  const update = (patch: Partial<ProviderInput>) => { setInput(previous => ({ ...previous, ...patch })); setFeedback(null) }
  const apply = async (test: boolean) => {
    setRunning(test ? 'test' : 'save')
    setFeedback(null)
    try {
      const result = await (test ? window.yogurt.modelProviders.test(task, input) : window.yogurt.modelProviders.save(task, input))
      if (result.ok && !test) {
        setInput(previous => ({ ...previous, apiKey: undefined }))
        onSaved(await window.yogurt.modelProviders.get())
      }
      setFeedback({ text: message(result, test), ok: result.ok })
    } catch {
      setFeedback({ text: t('Model settings could not be saved or tested.'), ok: false })
    } finally { setRunning(null) }
  }
  const taskLabel = task === 'transcription' ? t('Transcription model') : t('Summary model')
  return <form className="settings-group provider-settings" data-testid={`model-provider-${task}`} onSubmit={event => { event.preventDefault(); void apply(false) }}>
    <div className="settings-row">
      <div className="settings-row-copy">
        <label htmlFor={`${id}-mode`} className="settings-label">{taskLabel}</label>
        <p className="settings-description">{saved.mode === 'local' ? t('Currently using the local model.') : t('Currently using your external API.')}</p>
      </div>
      <select className="settings-select" id={`${id}-mode`} value={input.mode} disabled={!!running} onChange={event => update({ mode: event.target.value === 'external' ? 'external' : 'local' })}>
        <option value="local">{t('Local model')}</option>
        <option value="external">{t('External API')}</option>
      </select>
    </div>
    {input.mode === 'external' && <div className="provider-fields">
      <p className="settings-description">{task === 'transcription' ? t('After recording, audio is sent to your Qwen speech endpoint.') : t('Transcript and notes are sent to your OpenAI-compatible endpoint when generating a summary.')}</p>
      {task === 'transcription' && <p className="settings-description">{t('Test connection uses a short public audio sample.')}</p>}
      <label className="settings-label">{t('API endpoint')}
        <input className="settings-name-field" type="url" required maxLength={500} value={input.endpoint} onChange={event => update({ endpoint: event.target.value })} placeholder={task === 'transcription' ? 'https://workspace.cn-beijing.maas.aliyuncs.com' : MODEL_DEFAULTS.summary.endpoint} spellCheck={false} autoCapitalize="off" disabled={!!running} />
      </label>
      <label className="settings-label">{t('Model ID')}
        <input className="settings-name-field" required maxLength={150} value={input.model} onChange={event => update({ model: event.target.value })} spellCheck={false} autoCapitalize="off" disabled={!!running} />
      </label>
      <label className="settings-label">{t('API key')}
        <input className="settings-name-field" type="password" maxLength={4096} value={input.apiKey ?? ''} onChange={event => update({ apiKey: event.target.value })} placeholder={saved.hasKey && input.endpoint.trim().replace(/\/+$/, '') === saved.endpoint ? t('API key saved') : undefined} autoComplete="new-password" disabled={!!running} />
      </label>
    </div>}
    <div className="settings-row provider-actions">
      {feedback && <span className="settings-description" role={feedback.ok ? 'status' : 'alert'}>{feedback.text}</span>}
      <div className="settings-row-actions">
        {input.mode === 'external' && <button type="button" className="workspace-button" disabled={!!running || !input.endpoint.trim() || !input.model.trim()} onClick={() => void apply(true)}>{running === 'test' ? t('Testing connection…') : t('Test connection')}</button>}
        <button className="workspace-button primary" type="submit" disabled={!!running || (input.mode === 'local' && saved.mode === 'local')}>{t('Save')}</button>
      </div>
    </div>
  </form>
}

export function ModelProviderSettings({ onMode }: { onMode: (external: boolean) => void }) {
  const [prefs, setPrefs] = useState<ProviderPreferences | null>(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let active = true
    void window.yogurt.modelProviders.get().then(value => {
      if (active) {
        setPrefs(value)
        onMode(value.transcription.mode === 'external')
      }
    }).catch(() => { if (active) setFailed(true) })
    return () => { active = false }
  }, [onMode])
  return <section aria-labelledby="model-providers-heading" className="provider-section">
    <h2 id="model-providers-heading" className="settings-heading">{t('Model providers')}</h2>
    {failed && <p role="alert" className="settings-description">{t('Model settings could not be loaded.')}</p>}
    {prefs && <>
      <ProviderEditor task="transcription" saved={prefs.transcription} onSaved={value => {
        setPrefs(value)
        onMode(value.transcription.mode === 'external')
      }} />
      <ProviderEditor task="summary" saved={prefs.summary} onSaved={setPrefs} />
    </>}
  </section>
}
