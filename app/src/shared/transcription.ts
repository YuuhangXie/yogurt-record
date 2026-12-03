import { t } from './i18n'
export type TranscriptionState = 'manual' | 'preparing' | 'queued' | 'transcribing' | 'waiting-model' | 'waiting-recording' | 'stopped' | 'error' | 'correction-conflict' | 'done'
export const transcriptionBusy = (state?: TranscriptionState | null) => !!state && ['preparing','queued','transcribing','waiting-model','waiting-recording'].includes(state)
export function transcriptionLabel(state?: TranscriptionState | null) {
  if (state === 'correction-conflict') return t('The new transcript could not be matched to your edits. Your previous transcript was kept.')
  return state === 'manual' ? t('You can transcribe this call when you are ready.') : state === 'preparing' ? t('Preparing audio…') : state === 'waiting-model' ? t('Waiting for the speech model') : state === 'waiting-recording' ? t('Waiting for recording to stop') : state === 'stopped' ? t('Transcription stopped.') : state === 'error' ? t("Yogurt couldn't transcribe this file.") : state && state !== 'done' ? t('Transcribing…') : undefined
}
