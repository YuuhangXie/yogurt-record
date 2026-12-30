import { randomUUID } from 'node:crypto'
import { open, mkdtemp, rm, rename, type FileHandle } from 'node:fs/promises'
import { dirname, extname, join } from 'node:path'
import { app, dialog, ipcMain, type BrowserWindow, type IpcMainInvokeEvent } from 'electron'
import { fileNameFor } from '../shared/exportNotes'
import { t } from '../shared/i18n'
import type { VideoJob, VideoTrack } from '../shared/videoExport'
import { isId } from './ipcArgs'
import { isFake } from './paths'
import { playbackFile, type AudioExt } from './audio'

const block = 4 * 1024 * 1024
type Job = {
  token: string
  handles: Map<VideoTrack, FileHandle>
  sizes: VideoJob['sizes']
  file: string
  staging: string
  target: FileHandle
  end: number
  close: () => void
}

/** Only the trusted main window can start an export. It never chooses a local path. */
export function hookVideoExport(d: {
  window: () => BrowserWindow | undefined | null
  meeting: (id: string) => { title: string; startedAt: number } | undefined
  dir: (id: string) => string
  screen: (id: string) => Promise<string>
  ready: (id: string) => Promise<void>
  exts: AudioExt[]
}) {
  let current: Job | undefined, choosing = false
  const trusted = (e: IpcMainInvokeEvent) => e.sender === d.window()?.webContents && e.senderFrame === e.sender.mainFrame
  const check = (e: IpcMainInvokeEvent, token: unknown) => {
    if (!trusted(e) || !current || current.token !== token) throw new Error('No such export')
    return current
  }
  const finish = async (job: Job, save: boolean) => {
    if (job !== current) throw new Error('Export ended')
    current = undefined
    job.close()
    try {
      await Promise.all([...job.handles.values()].map(f => f.close()).concat(job.target.close()))
      if (!save) return
      const path = join(job.staging, 'recording.mp4')
      const { Input, FilePathSource, MP4, EncodedPacketSink } = await import('mediabunny')
      const input = new Input({ source: new FilePathSource(path), formats: [MP4] })
      try {
        const video = await input.getPrimaryVideoTrack(), audio = await input.getPrimaryAudioTrack()
        if (!video || !await new EncodedPacketSink(video).getFirstPacket() ||
          (job.handles.size > 1 && (!audio || !await new EncodedPacketSink(audio).getFirstPacket()))) throw new Error('Incomplete recording')
      } finally { input.dispose() }
      await rename(path, job.file)
    } finally { await rm(job.staging, { force: true, recursive: true, maxRetries: 3 }) }
  }
  ipcMain.handle('video-export:start', async (e, id: unknown, tracks: unknown): Promise<VideoJob | null> => {
    const win = d.window()
    if (!win || !trusted(e) || !isId(id) || current || choosing || !Array.isArray(tracks)
      || tracks.length > 2 || !tracks.every(t => t === 'me' || t === 'them')) throw new Error('Invalid video export')
    const meeting = d.meeting(id)
    if (!meeting) throw new Error('Missing recording')
    choosing = true
    const handles = new Map<VideoTrack, FileHandle>()
    let staging: string | undefined
    try {
      const defaultPath = join(app.getPath('documents'), fileNameFor(meeting.title, meeting.startedAt).slice(0, -2) + 'mp4')
      const file = (isFake() && process.env.YOGURT_EXPORT_PATH) || (await dialog.showSaveDialog(win, {
        defaultPath, title: t('Export MP4'), filters: [{ name: 'MP4', extensions: ['mp4'] }],
      })).filePath
      if (!file) return null
      if (extname(file).toLowerCase() !== '.mp4') throw new Error('Choose an MP4 file')
      await d.ready(id)
      const sizes: VideoJob['sizes'] = { screen: 0 }
      for (const track of new Set<VideoTrack>(['screen', ...tracks])) {
        const path = track === 'screen' ? await d.screen(id) : playbackFile(d.dir(id), track, d.exts)
        if (!path) throw new Error('Missing track')
        const fd = await open(path, 'r')
        handles.set(track, fd)
        sizes[track] = (await fd.stat()).size
        if (!sizes[track]) throw new Error('Empty track')
      }
      staging = await mkdtemp(join(dirname(file), '.yogurt-export-'))
      const token = randomUUID()
      if (win.isDestroyed() || !trusted(e) || !d.meeting(id)) throw new Error('Recording unavailable')
      const target = await open(join(staging, 'recording.mp4'), 'wx')
      const cancel = () => { if (current?.token === token) void finish(current, false).catch(() => {}) }
      const close = () => {
        e.sender.removeListener('destroyed', cancel)
        e.sender.removeListener('did-start-navigation', cancel)
        e.sender.removeListener('render-process-gone', cancel)
      }
      current = { token, sizes, handles, target, end: 0, file, staging, close }
      e.sender.once('destroyed', cancel)
      e.sender.once('did-start-navigation', cancel)
      e.sender.once('render-process-gone', cancel)
      return { token, sizes }
    } catch {
      for (const handle of handles.values()) await handle.close().catch(() => {})
      if (staging) await rm(staging, { recursive: true, force: true }).catch(() => {})
      throw new Error('Unable to prepare video export')
    } finally { choosing = false }
  })
  ipcMain.handle('video-export:read', async (e, token, track: VideoTrack, position: number, size: number) => {
    const job = check(e, token), fd = job.handles.get(track)
    if (!fd || !Number.isSafeInteger(position) || position < 0 || !Number.isSafeInteger(size) || size < 1
        || size > block || position + size > job.sizes[track]!) throw new Error('Invalid read')
    const data = Buffer.alloc(size)
    let offset = 0
    while (offset < data.length) {
      const { bytesRead } = await fd.read(data, offset, size - offset, position + offset)
      if (!bytesRead) throw new Error('Recording changed')
      offset += bytesRead
    }
    return data
  })
  ipcMain.handle('video-export:write', async (e, token, position: number, data: Uint8Array) => {
    const job = check(e, token)
    if (!Number.isSafeInteger(position) || position < 0 || position > job.end + block || !(data instanceof Uint8Array)
        || data.length > block) throw new Error('Invalid write')
    let offset = 0
    while (offset < data.length) {
      const { bytesWritten } = await job.target.write(data, offset, data.length - offset, position + offset)
      if (!bytesWritten) throw new Error('Short write')
      offset += bytesWritten
    }
    job.end = Math.max(job.end, position + data.length)
  })
  ipcMain.handle('video-export:finish', (e, token, save) => finish(check(e, token), save === true))
}
