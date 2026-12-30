import { AudioLines } from './Icons'
import { InlineError } from './InlineError'
import { t } from '../../../shared/i18n'
import { transcriptionLabel, type TranscriptionState } from '../../../shared/transcription'
import { SwapText } from './Swap'
import { StopIcon } from './StopIcon'

export function TranscriptionControl({state,onStop}:{state:TranscriptionState;onStop:()=>void}) {
  const title=state==='preparing'?t('Cancel'):t('Stop transcription')
  return <button className="ghost-btn note-resume-action" data-processing="true" aria-busy="true" data-testid="transcription-stop" aria-label={title} title={title} onClick={onStop}>
    <StopIcon />
    <SwapText text={state==='preparing'?t('Preparing audio…'):t('Transcribing…')}/>
  </button>
}

export type TranscriptNotice =
  | { kind: 'live'; state: import('../../../shared/types').LiveSpeechStatus }
  | { kind: 'after-call' }
  | { kind: 'manual-call' }
  | { kind: 'waiting'; state: 'waiting-model' | 'waiting-recording' }
  | { kind: 'retained-edits' }
  | { kind: 'transcribe'; state?: 'manual' | 'stopped' | 'error' | 'correction-conflict'; run: () => void; disabled: boolean }
  | { kind: 'upload'; run: () => void }

export function transcriptionNotice(state: TranscriptionState | null | undefined, run: () => void, disabled: boolean): TranscriptNotice | undefined {
  if (state === 'waiting-model' || state === 'waiting-recording') return { kind: 'waiting', state }
  if (!state || state === 'manual' || state === 'stopped' || state === 'error' || state === 'correction-conflict') return { kind: 'transcribe', state: state ?? undefined, run, disabled }
}

export function TranscriptionNotice({ notice, centered, hasLines }: { notice: TranscriptNotice; centered: boolean; hasLines: boolean }) {
  if (notice.kind === 'live') {
    const text = {
      connecting: t('Connecting to live transcription…'),
      ready: t('Live transcription is on. The transcript will be finalized after recording.'),
      retrying: t('Live transcription disconnected. Reconnecting while recording continues.'),
      configuration: t('Check the live model and API key. Recording continues without this preview.'),
    }[notice.state]
    return <p role="status" data-testid="live-speech-status" className="transcription-notice text-xs text-muted">
      {text}
      {notice.state === 'configuration' && <button type="button" className="ghost-btn ms-2" onClick={() => window.yogurt.nav.go('/settings/recording')}>{t('Model settings')}</button>}
    </p>
  }
  if (notice.kind === 'retained-edits') return <p role="status" data-testid="transcript-retained-edits" className="transcription-notice text-xs text-muted">
    {t('Retranscription finished. Your previous text and speaker assignments were kept where the edits could not be matched.')}
  </p>
  if (notice.kind === 'manual-call' || notice.kind === 'after-call' || notice.kind === 'waiting') return <p role="status" className={centered ? undefined : 'transcription-notice text-xs text-muted'}>{notice.kind === 'manual-call' ? t('You can transcribe this call when you are ready.') : notice.kind === 'after-call' ? t('Yogurt will transcribe this call after you stop recording.') : transcriptionLabel(notice.state)}</p>

  const upload = notice.kind === 'upload'
  const message = upload ? t("Yogurt couldn't read this audio file.") : notice.state === 'manual' ? t('You can transcribe this call when you are ready.') : transcriptionLabel(notice.state)
  const label = upload ? t('Upload a file') : hasLines ? t('Continue transcription') : t('Transcribe')
  const button = <button type="button" data-testid={upload ? undefined : 'transcription-continue'} disabled={!upload && notice.disabled} onClick={notice.run}
    className={centered || upload ? `workspace-button${!upload && notice.state === 'manual' ? ' primary' : ''}` : 'summary-generate flex items-center gap-2.5 rounded-xl px-3 py-2 text-start text-sm whitespace-nowrap text-ink hover:bg-[var(--line)] focus-visible:bg-[var(--line)] disabled:opacity-50'}>
    {!centered && !upload && <AudioLines size={15} className="text-muted" aria-hidden="true" />}{label}
  </button>

  if (upload && !centered) return <InlineError testId="upload-preparation-failed"><span>{message}</span>{button}</InlineError>
  return <div data-testid={upload ? 'upload-preparation-failed' : 'transcription-notice'} data-state={upload ? 'failed' : undefined} role={upload ? 'alert' : undefined}
    className={centered ? 'transcript-empty-notice' : 'summary-stopped transcription-notice'}>
    {message && <p role={upload ? undefined : 'status'}>{message}</p>}
    {button}
    {notice.kind === 'transcribe' && notice.state === 'error' && <button type="button" className="ghost-btn" onClick={() => window.yogurt.nav.go('/settings/recording')}>{t('Model settings')}</button>}
  </div>
}
