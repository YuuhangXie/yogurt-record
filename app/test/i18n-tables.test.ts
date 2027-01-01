import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { LOCALES, type Entry } from '../src/shared/i18n'
// @ts-expect-error plain JS script
import { i18nKeys } from '../scripts/i18n-keys.mjs'

const keys: string[] = i18nKeys()
// Yogurt Record's model settings, transcript editor and update channels ship in English and Chinese.
const englishFallback = new Set([
  "Review uncertain speakers",
  "Choose speaker",
  "Count all speakers, including yourself if you spoke. Save to use this count for regrouping or supported file transcription.",
  "Feishu",
  "DingTalk",
  "WeCom",
  "Export MP4",
  "Include microphone audio",
  "Include meeting audio",
  "Save video",
  "Cancel export",
  "Video exported.",
  "MP4 export failed. Check the recording and available disk space.",
  "This computer cannot encode H.264 or AAC.",
  "Enable speaker identification and download its model first.",
  "No saved audio for this meeting.",
  "Finish recording or transcription before regrouping.",
  "Could not regroup. The transcript is unchanged.",
  "Speaker changes applied. You can undo this in the transcript.",
  "The transcript changed. Preview the groups again.",
  "Review speaker changes",
  "Kept names",
  "Uncertain lines left alone",
  "No speaker changes suggested.",
  "Unknown speaker",
  "Back",
  "Apply selected",
  "Identifying speakers…",
  "Preview new groups",
  "Analyzes saved audio locally. Your words and manually assigned speakers stay unchanged.",
  "Ask model",
  "When you ask a question, your question, recent conversation and matching meeting content are sent to this endpoint. Search stays local.",
  "Stop test",
  "Test audio for 5 seconds",
  "App or system",
  "Microphone",
  "Stop playback",
  "Listen",
  "No sound detected",
  "Test stopped. Check your audio settings and try again.",
  "Connecting to live transcription…",
  "Live transcription is on. The transcript will be finalized after recording.",
  "Live transcription disconnected. Reconnecting while recording continues.",
  "Check the live model and API key. Recording continues without this preview.",
  "Audio and MP4 video",
  "Video is saved locally for playback. Only audio is used for transcription.",
  "Attach original video",
  "Choose the original MP4 with matching audio duration.",
  "Local preview · {time} · Text and speakers may change",
  "Reduce fillers",
  "Reading only. Editing always shows the original words.",
  "Combining the sections…",
  "Save Word document…",
  "Save plain text…",
  "Save subtitles…",
  "Open now and transcribe when ready",
  "Preparing local transcription",
  "Local speech model unavailable. Recording is still available.",
  "Resume with all system audio?",
  "This adds audio only. The previous window selection no longer applies. Your microphone follows Recording settings.",
  "Sound source",
  "All system audio",
  "Selected app only",
  "No system audio",
  "Includes child processes and may include other tabs. Check the audio level after starting.",
  "Other apps and notifications may also be recorded.",
  "Video only. No audio will be transcribed.",
  "Could not capture this app. Select the window again or choose another sound source.",
  "Both audio tracks failed to save. Check disk space.",
  "Microphone audio failed to save. Check disk space.",
  "System audio failed to save. Check disk space.",
  "App audio unavailable. Other apps are still excluded.",
  "Less than 1 GB left on the recording drive. Free up space soon.",
  "Assign to",
  "Change speaker",
  "Enter transcript text before saving.",
  "Finish proofreading",
  "Listen to segment at {time}",
  "Merge all {total} segments",
  "Moved {total} segments to {speaker}",
  "Only this segment",
  "Rename speaker group",
  "Segment assigned to {speaker}",
  "Speaker renamed to {speaker}",
  "The transcript has changed. Review the latest version before trying again.",
  "Transcript edit saved",
  "Transcript edit undone",
  "Record audio only",
  "Record screen and audio",
  "Record this meeting?",
  "Tencent Meeting",
  "Beta includes new stable and beta releases.",
  "App update mirror",
  "Updates use GitHub by default. Enter an HTTPS address to use a custom mirror.",
  "Model download source",
  "Automatic switches to HF-Mirror when Hugging Face is unavailable.",
  "Automatic",
  "Hugging Face only",
  "Prefer HF-Mirror",
  "Couldn't download the update. Try again.",
  "Couldn't open the installer. Try again.",
  "Open installer",
  "Beta releases",
  "Check for updates automatically",
  "Download update",
  "No releases in this channel yet.",
  "Stable releases",
  "Update channel",
  "Version {version} is available",
  "Audio is sent to your Qwen endpoint when the selected transcription mode runs.",
  "Short-file transcription",
  "Real-time transcription",
  "Long-file transcription",
  "Optional model ID",
  "Long-file transcription uploads audio to Alibaba Cloud temporary storage.",
  "Live text is a preview. The transcript and speaker groups are finalized after recording.",
  "Add a real-time model below to enable transcription during the call.",
  "Record microphone",
  "Turn this off to record call audio only. You can turn the microphone on during a recording.",
  "Record screen or window",
  "Recording source",
  "Screen",
  "App window",
  "No recording sources found.",
  "Screen recording could not start. Check your screen recording permission and try again.",
  "The video recording could not be saved.",
  "The video recording could not be played.",
  "Watch recording",
  "Recording video",
  "Subtitles",
  "Configure a real-time model to transcribe while recording.",
  "Applies to every line in this speaker group.",
  "I couldn’t find a matching passage. Try a specific keyword or select a meeting to search.",
  "The speech test audio is missing from this app build.",
  "The API responded without speech for the test sample.",
  "Test connection uses a short public audio sample.",
  "Expected speakers",
  "Detected speaker groups",
  "Detected and expected speaker counts differ.",
  "Speaker groups",
  "API endpoint",
  "API key saved",
  "Choose a speaker",
  "Connection succeeded.",
  "Currently using the local model.",
  "Currently using your external API.",
  "Edit transcript",
  "Edit transcript line at {time}",
  "Enter a valid endpoint, model ID and any required API key.",
  "External API",
  "Local model",
  "Model ID",
  "Model preference saved.",
  "Model providers",
  "Model settings",
  "Model settings could not be loaded.",
  "Model settings could not be saved or tested.",
  "New speaker group",
  "Retranscription finished. Your previous text and speaker assignments were kept where the edits could not be matched.",
  "Speaker name",
  "Summary model",
  "Test connection",
  "Testing connection…",
  "That speaker already exists. Choose the speaker from the list.",
  "The new transcript could not be matched to your edits. Your previous transcript was kept.",
  "The provider could not be reached. Check the endpoint and try again.",
  "The model reached its output limit before completing the answer. Try again or choose another model.",
  "The model returned no final answer. Try again or check your model settings.",
  "The provider did not accept this model or request.",
  "The provider rejected the API key. Check the key and endpoint.",
  "The transcript could not be edited. Try again.",
  "Transcript and notes are sent to your OpenAI-compatible endpoint when generating a summary.",
  "Transcript text",
  "Transcription model",
  "Re-enter and save your API key.",
  "The API key could not be saved on this computer.",
  "Remove this calendar and add its link again.",
])
const dir = join(__dirname, '../src/shared/locales')
const load = (id: string): Record<string, Entry> => JSON.parse(readFileSync(join(dir, `${id}.json`), 'utf8'))
const blanks = (s: string) => [...new Set(s.match(/\{\w+\}/g) ?? [])].sort()
const forms = (e: Entry) => (typeof e === 'string' ? [e] : Object.values(e))

it('translates summary cancellation and its restart state in every locale', () => {
  for (const { id } of LOCALES) for (const key of ['Stop summarizing', 'Preparing…', 'Writing the summary', 'Summary stopped.', 'Generate summary']) {
    expect(keys).toContain(key)
    if (id === 'en' && (key === 'Generate summary' || key === 'Preparing…')) continue
    expect(load(id)[key]).toBeTypeOf('string')
    expect(load(id)[key]).not.toBe('')
    if (id !== 'en') expect(load(id)[key]).not.toBe(key)
  }
})

it('translates the app location choice and removes the old Mac toggle labels', () => {
  for (const { id } of LOCALES) {
    const table = load(id)
    for (const key of ['Show Yogurt in', 'Menu bar and Dock', 'Menu bar only', 'Dock only']) {
      expect(keys).toContain(key)
      expect(table[key]).toBeTypeOf('string')
      expect(table[key]).not.toBe('')
      if (id !== 'en') expect(table[key]).not.toBe(key)
    }
    for (const key of ['Show Yogurt in the menu bar', 'Show Yogurt in the Dock']) {
      expect(keys).not.toContain(key)
      expect(table).not.toHaveProperty(key)
    }
  }
})

it('translates the summary waiting label in every locale', () => {
  const key = 'Reading the transcript…'
  expect(keys).toContain(key)
  for (const { id } of LOCALES) {
    expect(load(id)[key]).toBeTypeOf('string')
    expect(load(id)[key]).not.toBe('')
    if (id !== 'en') expect(load(id)[key]).not.toBe(key)
  }
})

it('translates the agenda date command in every locale', () => {
  const key = 'Go to {date}'
  expect(keys).toContain(key)
  for (const { id } of LOCALES) {
    expect(load(id)[key]).toBeTypeOf('string')
    expect(load(id)[key]).toContain('{date}')
    if (id !== 'en') expect(load(id)[key]).not.toBe(key)
  }
})

it('translates day arrows and removes unused week arrows in every locale', () => {
  for (const { id } of LOCALES) {
    const table = load(id)
    for (const key of ['Previous day', 'Next day']) {
      expect(keys).toContain(key)
      expect(table[key]).toBeTypeOf('string')
      expect(table[key]).not.toBe('')
      if (id !== 'en') expect(table[key]).not.toBe(key)
    }
    for (const key of ['Previous week', 'Next week']) {
      expect(keys).not.toContain(key)
      expect(table).not.toHaveProperty(key)
    }
  }
})

it('translates agenda marker labels in every locale', () => {
  for (const { id } of LOCALES) {
    const table = load(id)
    for (const key of ['Recording', 'Paused', 'Has notes']) {
      expect(keys).toContain(key)
      if (id !== 'en') {
        expect(table[key]).toBeTypeOf('string')
        expect(table[key]).not.toBe('')
        expect(table[key]).not.toBe(key)
      }
    }
    expect(table).not.toHaveProperty('In progress')
  }
})

it('translates the contextual recording action and menu timing in every locale', () => {
  for (const { id } of LOCALES) {
    const table = load(id)
    for (const key of ['New recording', 'Record {title}', 'Take notes · {title}', 'Resume notes · {title}', 'Take notes · {count} now', 'Now', 'in {count} min']) {
      expect(keys).toContain(key)
      expect(table[key]).toBeDefined()
      expect(forms(table[key]).every(value => value.trim().length > 0)).toBe(true)
      if (id !== 'en') expect(forms(table[key])).not.toContain(key)
    }
  }
})

it('uses Ask and conversations throughout the interface', () => {
  // Chat names the fresh-conversation action and selected scope group; the page remains Ask.
  expect(keys.filter(key => /\bchats?\b/i.test(key))).toEqual(['In this chat', 'New chat'])
  expect(keys).toContain('Ask')
  expect(keys).toContain('Conversations')
})

it('names the AI download directly in every locale', () => {
  for (const { id } of LOCALES) {
    const table = load(id)
    for (const key of ['Downloading AI', 'Downloading AI · {percent}', 'AI download stopped', 'Upgrading AI', 'Upgrading AI · {percent}', 'AI upgrade paused']) {
      expect(keys).toContain(key)
      expect(table[key]).toBeTypeOf('string')
    }
    expect(Object.keys(table).filter(key => key.startsWith('Setting up notes') || key === "Couldn't download notes")).toEqual([])
  }
})

it('translates the popover readout and support in every locale', () => {
  for (const { id } of LOCALES) {
    const table = load(id)
    for (const key of [
      'Download stopped', 'Upgrade paused', 'about {minutes} min left',
      'You can record meetings. AI summaries and Ask work when this finishes.',
      "Once this model is ready, we'll remove the old one.",
    ]) {
      expect(keys).toContain(key)
      expect(table[key]).toBeTypeOf('string')
      expect(table[key]).not.toBe('')
      if (id !== 'en') expect(table[key]).not.toBe(key)
    }
  }
  expect(keys).not.toContain('Next, a better notes model ({size} GB) downloads in the background.')
})

it('keeps checklist Close separate from Hide checklist in every locale', () => {
  for (const { id } of LOCALES.filter(l => l.id !== 'en')) {
    const table = load(id)
    for (const key of ['More', 'Close', 'Hide checklist']) expect(table[key]).toBeTypeOf('string')
    expect(table.Close).not.toBe(table['Hide checklist'])
  }
})

it('explains the notes model benefit and removal in every locale', () => {
  for (const { id } of LOCALES) {
    const table = load(id)
    for (const key of [
      "More detailed, accurate notes. Replaces the current model, so you don't keep both.",
      'Removing this model restores the smaller one.',
      'Getting the smaller model · {progress}',
      'The larger model keeps running summaries and Ask until then, and is removed after.',
      'Removing…',
    ]) {
      expect(keys).toContain(key)
      expect(table[key]).toBeTypeOf('string')
      if (id !== 'en') expect(table[key]).not.toBe(key)
    }
  }
})

it('translates the skipped-model toast and Settings action in every locale', () => {
  for (const { id } of LOCALES) {
    const table = load(id)
    for (const key of ['AI upgrade skipped', 'Settings']) {
      expect(keys).toContain(key)
      expect(table[key]).toBeTypeOf('string')
      expect(table[key]).not.toBe('')
      // Filipino keeps the word Settings as macOS does
      if (id !== 'en' && !(id === 'fil' && key === 'Settings')) expect(table[key]).not.toBe(key)
    }
  }
})

describe('English', () => {
  const en = load('en')
  it('has both forms for every text with a count', () => {
    const counted = keys.filter((k) => k.includes('{count}'))
    expect(counted.filter((k) => typeof en[k] !== 'object' || !en[k].one || !en[k].other)).toEqual([])
  })
  it('keeps no forms for text the app no longer shows', () => {
    expect(Object.keys(en).filter((k) => !keys.includes(k))).toEqual([])
  })
})

describe.each(LOCALES.filter((l) => l.id !== 'en'))('$english', ({ id }) => {
  it('has a table', () => expect(existsSync(join(dir, `${id}.json`))).toBe(true))
  it('translates Ask rather than using the English label', () => {
    expect(load(id).Ask).not.toBe('Ask')
  })
  const table = existsSync(join(dir, `${id}.json`)) ? load(id) : {}
  it('translates all required text for this locale', () => {
    const chinese = id === 'zh-CN' || id === 'zh-TW'
    expect(keys.filter(k => !(k in table) && (chinese || !englishFallback.has(k)))).toEqual([])
  })
  it('keeps nothing the app no longer shows', () => {
    expect(Object.keys(table).filter((k) => !keys.includes(k))).toEqual([])
  })
  it('keeps every blank, and leaves none empty', () => {
    const wrong = Object.entries(table).filter(([k, v]) => {
      if (typeof v !== 'string' && !v.other) return true
      if (forms(v).some((f) => !f.trim())) return true
      const other = typeof v === 'string' ? v : v.other!
      // a singular form may say "one" instead of {count}
      return blanks(other).join() !== blanks(k).join() || forms(v).some((f) => blanks(f).some((b) => !blanks(k).includes(b)))
    }).map(([k]) => k)
    expect(wrong).toEqual([])
  })
})

it('translates recording deletion and retention in every locale', () => {
  for (const { id } of LOCALES) for (const old of ['Delete recording', 'Delete recording?', "Yogurt couldn't delete the recording.", 'Keep recordings after meetings', 'Turn off to delete audio after the transcript and summary are saved.', 'Only applies to meetings that finish from now on.']) expect(load(id)[old]).toBeUndefined()
  for (const { id } of LOCALES) for (const key of ["Recording deleted", "Settings", "Delete audio", "Delete audio?", "The audio is deleted for good. Your transcript and notes stay.", "Keep the audio until the transcript is saved.", "Yogurt couldn't delete the audio.", "Keep audio recordings after meetings", "When off, new meetings' audio is deleted once the summary is saved."]) {
    expect(keys).toContain(key)
    expect(load(id)[key]).toBeTypeOf('string')
    if (id !== 'en' && !(id === 'fil' && key === 'Settings')) expect(load(id)[key]).not.toBe(key)
  }
})

it('translates the context selector search in every locale', () => {
  for (const key of ['Search…', 'Search meetings and folders']) {
    expect(keys).toContain(key)
    for (const { id } of LOCALES) {
      expect(load(id)[key]).toBeTypeOf('string')
      expect(load(id)[key]).not.toBe('')
      if (id !== 'en') expect(load(id)[key]).not.toBe(key)
    }
  }
})

it('translates additional context results and their singular form', () => {
  const key = '{count} more results'
  expect(keys).toContain(key)
  for (const { id } of LOCALES) {
    const entry = load(id)[key]
    expect(entry).toBeDefined()
    expect(forms(entry).every(value => value.trim().length > 0)).toBe(true)
    if (id !== 'en') expect(forms(entry)).not.toContain(key)
  }
  expect(load('en')[key]).toEqual({ one: '{count} more result', other: key })
})


it('translates scope labels and actions in every locale', () => {
  for (const key of ['All meetings', 'Choose meetings or folders', 'In this chat', 'and {count} others', 'and {count} more', 'Clear']) {
    expect(keys).toContain(key)
    for (const { id } of LOCALES) {
      expect(load(id)[key]).toBeDefined()
      if (id !== 'en') expect(forms(load(id)[key])).not.toContain(key)
    }
  }
  expect(load('en')['and {count} others']).toEqual({ one: 'and {count} more', other: 'and {count} more' })
})


it('translates the closest matching meeting and count in every locale', () => {
  const key = 'Reading {title} {others}…'
  expect(keys).toContain(key)
  for (const { id } of LOCALES) {
    if (id === 'en') continue
    expect(load(id)[key]).toBeTypeOf('string')
    expect(load(id)[key]).not.toBe(key)
    expect(load(id)[key]).toContain('{title}')
    expect(load(id)[key]).toContain('{others}')
  }
})


it('translates the searched scope line in every locale', () => {
  for (const key of ['Searched all meetings', 'Searched {name}']) {
    expect(keys).toContain(key)
    for (const { id } of LOCALES) {
      expect(load(id)[key]).toBeTypeOf('string')
      expect(load(id)[key]).not.toBe('')
      if (id !== 'en') expect(load(id)[key]).not.toBe(key)
    }
  }
})

it('translates the summary language setting in every locale', () => {
  for (const key of ['Summary language', 'Same as the meeting', 'Used for new summaries and when you write them again.']) {
    expect(keys).toContain(key)
    for (const { id } of LOCALES) {
      expect(load(id)[key]).toBeTypeOf('string')
      expect(load(id)[key]).not.toBe('')
      if (id !== 'en') expect(load(id)[key]).not.toBe(key)
    }
  }
})

it('translates the ungrouped people heading in every locale', () => {
  expect(keys).toContain('Other people')
  for (const { id } of LOCALES) {
    expect(load(id)['Other people']).toBeTypeOf('string')
    expect(load(id)['Other people']).not.toBe('')
    if (id !== 'en') expect(load(id)['Other people']).not.toBe('Other people')
  }
})

it('translates transcript match counts and navigation in every locale', () => {
  for (const { id } of LOCALES) {
    for (const key of ['{current} of {count}', 'No matches', 'Previous match', 'Next match']) {
      expect(keys).toContain(key)
      const entry = load(id)[key]
      expect(entry).toBeDefined()
      expect(forms(entry).every(value => value.trim().length > 0)).toBe(true)
      if (id !== 'en') expect(forms(entry)).not.toContain(key)
    }
  }
})


it('translates both citation destinations in every locale', () => {
  for (const { id } of LOCALES) for (const key of ['Open in transcript', 'Open note']) {
    expect(keys).toContain(key)
    expect(load(id)[key]).toBeTypeOf('string')
    expect(load(id)[key]).not.toBe('')
    if (id !== 'en') expect(load(id)[key]).not.toBe(key)
  }
})

it('translates each active Ask wording in every locale', () => {
  for (const { id } of LOCALES) for (const key of ['Thinking…', 'Loading the model…', 'Writing the answer…', 'Stirring…', 'Swirling…', 'Culturing…', 'Churning…', 'Whisking…', 'Folding in…', 'Blending…', 'Straining…', 'Thickening…', 'Setting…', 'Chilling…', 'Spooning…', 'Layering…', 'Topping…', 'Smoothing…', 'Fermenting…', 'Summaries were shortened to fit.', 'There were no meetings from {from} to {to}.', 'These meetings do not have summaries yet.', 'There are too many meetings in this period. Try a shorter period.']) {
    expect(keys).toContain(key)
    expect(load(id)[key]).toBeTypeOf('string')
    expect(load(id)[key]).not.toBe('')
    if (id !== 'en') expect(load(id)[key]).not.toBe(key)
  }
})

it('removes the retired Ask waiting words from every locale', () => {
  for (const { id } of LOCALES) for (const key of ['Considering…', 'Working through it…']) expect(load(id)[key]).toBeUndefined()
})
