import { AnswerText } from './AnswerText'
import { t } from '../../../shared/i18n'
import type { NoteView } from '../../../shared/types'

export function SummaryWaiting({ part, outline = true, thinking, preview }: { part?: NoteView['part']; outline?: boolean; thinking?: boolean; preview?: string }) {
  return <div data-testid="note-enhanced-waiting" className="summary-waiting">
    <p className="settings-description" role="status" aria-live="polite">
      {part ? t('Reading a long meeting, part {part} of {of}…', { part: part.part, of: part.of }) : preview ? t('Combining the sections…') : !thinking && t('Reading the transcript…')}
      {thinking && <> {t('Thinking…')}</>}
    </p>
    {preview && <div data-testid="summary-section-preview" className="note-prose chat-answer mt-3 mb-5" dir="auto">
      <AnswerText md={preview} live={true} sources={[]} onSource={() => {}} animate={false} />
    </div>}
    {outline && !preview && <div className="summary-outline" aria-hidden="true">
      {[0, 1].map(block => <div key={block} className="summary-outline-block">
        <div className="summary-outline-bar summary-outline-heading" />
        {[0, 1].map(bullet => <div key={bullet} className="summary-outline-bullet">
          <div className="summary-outline-bar" />
        </div>)}
      </div>)}
    </div>}
  </div>
}
