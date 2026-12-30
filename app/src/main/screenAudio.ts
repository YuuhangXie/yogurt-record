import { execFile } from 'node:child_process'
import { release } from 'node:os'
import { promisify } from 'node:util'
import { validSpeakerCount } from '../shared/transcriptEdits'
import type { ScreenAudio } from '../shared/screenRecording'

export type RecordingAudio = { microphone: boolean; expectedSpeakerCount?: number; system?: 'off' | `${number}:${number}` }

export function supportsAppAudio(platform: string = process.platform, version = release()) {
  return platform === 'win32' && Number(version.split('.')[2]) >= 20348
}

// The renderer chooses a mode, never a PID. Resolve a source from Electron's
// current picker and bind its HWND and owner together across device changes.
export async function screenAudio(source: string, choice: ScreenAudio, binary: string, platform: string = process.platform, version = release(),
  resolve = async (hwnd: string) => Number((await promisify(execFile)(binary, ['window-pid', hwnd], { timeout: 3000, windowsHide: true })).stdout)
): Promise<RecordingAudio | null> {
  if (typeof choice?.microphone !== 'boolean') return null
  const count = choice.expectedSpeakerCount ?? null
  if (!validSpeakerCount(count)) return null
  const options = { microphone: choice.microphone, ...(count ? { expectedSpeakerCount: count } : {}) }
  if (choice.mode === 'all') return options
  if (platform !== 'win32') return null
  if (choice.mode === 'off') return { ...options, system: 'off' }
  if (choice.mode !== 'app' || !supportsAppAudio(platform, version)) return null
  const hwnd = /^window:([1-9]\d{0,14}):\d+$/.exec(source)?.[1]
  if (!hwnd) return null
  const pid = await resolve(hwnd).catch(() => 0)
  if (!Number.isSafeInteger(pid) || pid <= 0 || pid > 0xffffffff) return null
  return { ...options, system: `${Number(hwnd)}:${pid}` }
}
