export const IMPORTED_VIDEO = 'imported.mp4'
export const SCREEN_RECORDING = 'screen.webm'
export const SCREEN_PLAYBACK = 'screen.seekable.webm'
export const SCREEN_PARTIAL = 'screen.webm.part'
export const SCREEN_FRAMES = 'screen-frames'

export type ScreenSourceKind = 'screen' | 'window'
export type ScreenAudio = { mode: 'all' | 'off' | 'app'; microphone: boolean; expectedSpeakerCount?: number | null }
export type ScreenSource = { appAudio?: boolean; id: string; name: string; thumbnail: string }
export type ScreenRecordingState = { id: string; state: 'pause' | 'resume' | 'stop' }
export type SoundTest = { me: ArrayBuffer | null; them: ArrayBuffer | null }
export type ScreenRecordingApi = {
  soundTest(id: string, audio: ScreenAudio): Promise<SoundTest | null>
  stopTest(): void
  testLevel(cb: (level: { me: number; them: number }) => void): () => void
  takeOpenRequest(): Promise<boolean>
  onOpenRequest(cb: () => void): () => void
  sources(kind: ScreenSourceKind): Promise<ScreenSource[]>
  select(id: string, audio?: ScreenAudio): Promise<boolean>
  begin(folderId?: string): Promise<string | null>
  append(id: string, bytes: ArrayBuffer): Promise<void>
  frame(id: string, at: number, bytes: ArrayBuffer): Promise<void>
  finish(id: string): Promise<void>
  status(id: string): Promise<'recording' | 'saved' | 'imported' | 'attachable' | null>
  attach(id: string): Promise<'saved' | 'cancelled' | 'invalid'>
  onState(cb: (state: ScreenRecordingState) => void): () => void
}
