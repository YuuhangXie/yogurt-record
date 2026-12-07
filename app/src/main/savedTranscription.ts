import { TranscriptCorrectionConflict, type Segment, type Store } from './store'
import { isPhoneDraft, phoneDraftReplaced, phoneLanguage } from './companion/phoneImport'
import type { Track } from './capture'
import type { RecordedOptions } from './asr'
import type { TranscriptionState } from '../shared/transcription'

/** One queue for uploaded audio and saved recordings. Stopping never deletes either. */
export function createSavedTranscriptions(d: {
  store: Store; ready: () => boolean; recording: () => boolean
  /** its live transcript is still being finished: reading the saved recording now would race it (#127) */
  live?: (id: string) => boolean
  tracks: (id: string) => Promise<Partial<Record<Track,AsyncIterable<Float32Array>>>>
  transcribe: (id: string, tracks: Partial<Record<Track,AsyncIterable<Float32Array>>>, options: RecordedOptions) => Promise<boolean>
  external?: () => boolean
  draft?: (id:string) => void
  changed: (id: string,replaced?:boolean) => void; summarize: (id: string) => void
  /** a recording's transcript is whole (new, or put in place of the old one): whether or not a summary follows */
  transcribed?: (id: string, replaced: boolean) => void
}) {
  type Job = { id: string; abort: AbortController; stopped: boolean; preview?: Omit<Segment, 'id'>[] }
  let running: Job | undefined
  let draining=false, quitting=false
  const set=(id:string,state:TranscriptionState)=>{if(d.store.meeting(id)){d.store.updateMeeting(id,{transcriptionState:state});d.changed(id)}}
  const stopped=(id:string)=>{if(d.store.meeting(id)?.transcriptionAgain){d.store.cancelTranscriptionReplacement(id);d.draft?.(id);d.changed(id)}else set(id,'stopped')}
  const pump=async()=>{
    if(draining||quitting)return
    draining=true
    try {
      // a waiting label on a meeting whose transcript got done some other way would stay up for good (#127)
      for(const id of d.store.clearFinishedTranscriptionStates())d.changed(id)
      for(const meeting of d.store.untranscribedMeetings()) {
        if(quitting)break
        const id=meeting.id
        const current=d.store.meeting(id)
        if(!current||current.trashedAt!=null||['manual','stopped','error','correction-conflict','preparing','done'].includes(current.transcriptionState??''))continue
        if(d.live?.(id))continue
        if(d.recording()){set(id,'waiting-recording');continue}
        if(!d.ready()){set(id,'waiting-model');continue}
        const job: Job={id,abort:new AbortController(),stopped:false};running=job;set(id,'transcribing')
        const external = d.external?.() === true
        const drafting = external || !!current.transcriptionAgain
        try {
          const externalLines: Omit<Segment, 'id'>[] | undefined = external ? [] : undefined
          if (external) { d.store.beginTranscriptionReplacement(id); d.draft?.(id) }
          const tracks=await d.tracks(id)
          if(!Object.keys(tracks).length)throw new Error('No saved audio')
          const segments=external?[]:current.transcriptionAgain?d.store.transcriptionDraft(id):d.store.segments(id,{hidden:true})
          const fromMs:Partial<Record<Track,number>>={}
          for(const segment of segments)fromMs[segment.track]=Math.max(fromMs[segment.track]??0,segment.endMs)
          // a phone recording is heard in the language the phone said; everything else follows the spoken setting
          const language=phoneLanguage(current)
          const save: RecordedOptions['save'] = drafting ? segments => {
            if (job.abort.signal.aborted) return
            if (externalLines) {
              for (const segment of segments) externalLines.push(segment)
            } else {
              d.store.addTranscriptionDraft(id, segments)
              d.draft?.(id)
            }
          } : undefined
          const preview: RecordedOptions['preview'] = external ? lines => {
            if (job.abort.signal.aborted) return
            job.preview = lines
            d.draft?.(id)
          } : undefined
          const complete=await d.transcribe(id,tracks,{signal:job.abort.signal,fromMs,...(language?{language}:{}),...(external ? { external: true } : {}),save,preview})
          if(!d.store.meeting(id)||d.store.meeting(id)?.trashedAt!=null)continue
          if(job.abort.signal.aborted){if(job.stopped)stopped(id);else set(id,d.recording()?'waiting-recording':'queued');continue}
          if(!complete)throw new Error('Saved transcription incomplete')
          if(drafting&&(!external||d.store.segments(id).length>0)&&!(externalLines ?? d.store.transcriptionDraft(id)).some(line=>!line.hidden&&line.text.trim())){
            if(external)throw new Error('The external model returned no speech for an existing transcript')
            d.store.cancelTranscriptionReplacement(id);d.changed(id);continue
          }
          if(drafting)d.store.commitTranscriptionDraft(id,externalLines)
          else d.store.updateMeeting(id,{transcriptionPending:false,transcriptionDeferred:false,transcriptionState:'done'})
          d.store.clearRecordingSpeakers(id)
          d.changed(id,drafting)
          d.transcribed?.(id,drafting)
          // Replacing a transcript must not overwrite an existing or edited summary.
          // a phone recording's draft notes are rewritten once, by this computer's notes model
          const phoneDraft=isPhoneDraft(d.store.meeting(id))
          if(phoneDraft)phoneDraftReplaced(d.store,id)
          if(!meeting.summaryManual && (phoneDraft||(!current.transcriptionAgain && meeting.transcriptionDeferred)||!d.store.notes(id).enhanced?.trim()))d.summarize(id)
        } catch(error) {
          if(d.store.meeting(id)){
            if(error instanceof TranscriptCorrectionConflict){
              d.store.clearTranscriptionDraft(id);d.draft?.(id);set(id,'correction-conflict')
            }else{
              if(job.stopped)stopped(id);else set(id,job.abort.signal.aborted?'queued':'error')
            }
          }
          if(!job.abort.signal.aborted)console.error('Saved transcription failed',id,error)
        } finally {
          if(running===job)running=undefined
          if(job.preview)d.draft?.(id)
        }
      }
    } finally {
      draining=false
      // A live transcript resumes the queue when it closes. Reschedule only if a job can start now.
      if(!quitting&&!d.recording()&&d.ready()&&d.store.untranscribedMeetings().some(m=>m.transcriptionState==='queued'&&!d.live?.(m.id)))queueMicrotask(()=>void pump())
    }
  }
  return {
    async start(id:string,again=false) {
      const meeting=d.store.meeting(id)
      if(!meeting||meeting.trashedAt!=null||meeting.state==='recording'||running?.id===id)return false
      if(again)d.store.beginTranscriptionReplacement(id)
      d.store.updateMeeting(id,{transcriptionPending:true,transcriptionState:'queued'});d.changed(id);void pump();return true
    },
    stop(id:string) {
      const meeting=d.store.meeting(id)
      if(!meeting||!meeting.transcriptionPending||meeting.state==='recording')return
      if(running?.id===id){running.stopped=true;running.abort.abort();return}
      stopped(id)
    },
    pause(){running?.abort.abort()},
    shutdown(){quitting=true;running?.abort.abort()},
    resume(){quitting=false;void pump()},
    pump,
    busy:()=>!!running,
    owns:(id:string)=>running?.id===id,
    preview:(id:string)=>running?.id===id ? running.preview : undefined,
  }
}
