import { desktopCapturer, dialog, ipcMain, session, type BrowserWindow, type DesktopCapturerSource, type IpcMainInvokeEvent } from 'electron'
import { existsSync, renameSync } from 'node:fs'
import { mkdir, mkdtemp, open, readdir, rename, rm, writeFile, type FileHandle } from 'node:fs/promises'
import { join } from 'node:path'
import { isId } from './ipcArgs'
import { stageVideo } from './importVideo'
import { t } from '../shared/i18n'
import { IMPORTED_VIDEO, SCREEN_FRAMES, SCREEN_PARTIAL, SCREEN_RECORDING, type ScreenRecordingState } from '../shared/screenRecording'
import { prepareScreenPlayback } from './screenPlayback'
import { screenAudio, supportsAppAudio, type RecordingAudio } from './screenAudio'
import type { ScreenAudio } from '../shared/screenRecording'
import { soundCheck } from './soundCheck'
import { audioHelperPath } from './capture'

type Capture = {
  id: string; handle: FileHandle; dir: string; bytes: number; frames: number; lastFrame: number; frameInterval: number
  writing: Promise<void>; closed: Promise<void>; close: () => void; finishing?: Promise<void>
}

export function hookScreenRecording(d: {
  window: () => BrowserWindow | null | undefined
  dir: (id: string) => string
  known: (id: string) => boolean
  importDuration: (id: string) => number | undefined
  recording: () => boolean
  mic?: () => string | null
  openWindow: () => void
  start: (folderId?: string, audio?: RecordingAudio) => Promise<string | null>
  changed: () => void
  fake?: boolean
}) {
  let sources = new Map<string, DesktopCapturerSource>()
  let selected: DesktopCapturerSource | undefined
  let audio: RecordingAudio | undefined
  let granted = false, starting = false, sourceRequest = 0
  let openRequested = false
  let capture: Capture | undefined
  const preparing = new Map<string, Promise<string>>()
  const trusted = (e: IpcMainInvokeEvent) => e.sender === d.window()?.webContents && e.senderFrame === e.sender.mainFrame
  const send = (state: ScreenRecordingState) => {
    const contents = d.window()?.webContents
    if (contents && !contents.isDestroyed()) contents.send('screen-recording:state', state)
  }

  session.defaultSession.setDisplayMediaRequestHandler((request, reply) => {
    const contents = d.window()?.webContents
    const source = selected
    selected = undefined
    granted = !!source && !d.recording() && !!contents && request.frame === contents.mainFrame
      && request.videoRequested && !request.audioRequested && request.userGesture
    reply(granted && source ? { video: source } : {})
  })

  ipcMain.handle('screen-recording:take-open', e => {
    if (!trusted(e) || !openRequested) return false
    openRequested = false
    return !d.recording()
  })
  ipcMain.handle('screen-recording:sources', async (e, kind: unknown) => {
    if (!trusted(e) || d.recording() || (kind !== 'screen' && kind !== 'window')) return []
    const request = ++sourceRequest
    sources.clear()
    selected = undefined
    granted = false
    const list = d.fake
      ? [{ id: kind + ':1:0', name: kind === 'screen' ? 'Display 1' : 'Shared window' } as DesktopCapturerSource]
      : await desktopCapturer.getSources({ types: [kind], thumbnailSize: { width: 320, height: 180 } })
    if (request !== sourceRequest) return []
    sources = new Map(list.map(source => [source.id, source]))
    return list.map(source => ({ id: source.id, name: source.name, appAudio: kind === 'window' && supportsAppAudio(), thumbnail: source.thumbnail?.toDataURL() ?? '' }))
  })
  let testing: AbortController | undefined
  ipcMain.on('screen-recording:stop-test', event => {
    if (event.sender === d.window()?.webContents && event.senderFrame === event.sender.mainFrame) testing?.abort()
  })
  ipcMain.handle('screen-recording:test', async (e, id: unknown, choice: ScreenAudio) => {
    if (!trusted(e) || d.recording() || starting || testing || typeof id !== 'string' || !sources.has(id)
        || (choice?.mode === 'off' && !choice.microphone)) return null
    const test = testing = new AbortController()
    const abort = () => test.abort()
    e.sender.once('destroyed', abort)
    e.sender.once('did-start-navigation', abort)
    e.sender.once('render-process-gone', abort)
    try {
      const config = await screenAudio(id, choice, audioHelperPath())
      if (!config || !sources.has(id) || d.recording() || test.signal.aborted) return null
      return await soundCheck(config, d.mic?.() ?? null, test.signal, levels => {
        if (d.recording()) return abort()
        if (!test.signal.aborted && !e.sender.isDestroyed()) e.sender.send('screen-recording:test-level', levels)
      })
    } catch { return null }
    finally {
      e.sender.removeListener('destroyed', abort)
      e.sender.removeListener('did-start-navigation', abort)
      e.sender.removeListener('render-process-gone', abort)
      testing = undefined
    }
  })
  ipcMain.handle('screen-recording:select', async (e, id: unknown, choice?: ScreenAudio) => {
    if (!trusted(e) || testing || d.recording() || typeof id !== 'string') return false
    const request = ++sourceRequest
    selected = undefined
    granted = false
    audio = undefined
    const source = sources.get(id)
    if (!source) return false
    if (choice !== undefined) {
      const config = await screenAudio(source.id, choice, audioHelperPath())
      if (!config || request !== sourceRequest || d.recording()) return false
      audio = config
    }
    selected = source
    granted = d.fake === true
    return true
  })
  ipcMain.handle('screen-recording:begin', async (e, folder: unknown) => {
    if (!trusted(e) || !granted || starting || capture || d.recording()) return null
    granted = false
    selected = undefined
    sources.clear()
    starting = true
    try {
      const id = await d.start(isId(folder) ? folder : undefined, audio)
      if (!id) return null
      const dir = d.dir(id)
      await mkdir(dir, { recursive: true })
      const handle = await open(join(dir, SCREEN_PARTIAL), 'wx')
      let close!: () => void
      const closed = new Promise<void>(done => { close = done })
      capture = { id, handle, dir, bytes: 0, frames: 0, lastFrame: -Infinity, frameInterval: 0, writing: Promise.resolve(), closed, close }
      d.changed()
      return id
    } finally { starting = false }
  })
  ipcMain.handle('screen-recording:append', async (e, id: unknown, bytes: unknown) => {
    const c = capture
    if (!trusted(e) || !c || c.id !== id || c.finishing || !(bytes instanceof ArrayBuffer) || bytes.byteLength > 16 * 1024 ** 2) throw new Error('Invalid video chunk')
    const data = Buffer.from(bytes)
    c.writing = c.writing.then(async () => { await c.handle.writeFile(data); c.bytes += data.byteLength })
    await c.writing
  })
  ipcMain.handle('screen-recording:frame', async (e, id: unknown, at: unknown, bytes: unknown) => {
    const c = capture
    if (!trusted(e) || !c || c.id !== id || c.finishing || typeof at !== 'number' || !Number.isSafeInteger(at)
      || at < 0 || !(bytes instanceof ArrayBuffer) || bytes.byteLength > 1024 ** 2 || at - c.lastFrame < c.frameInterval) return
    c.lastFrame = at
    const dir = join(c.dir, SCREEN_FRAMES)
    await mkdir(dir, { recursive: true })
    if (c.frames >= 60) {
      // Thin older samples so long meetings keep images from beginning to end.
      const names = (await readdir(dir)).filter(name => /^\d+\.jpg$/.test(name)).sort((a, b) => parseInt(a) - parseInt(b))
      const discarded = names.filter((_name, i) => i % 2 === 1)
      await Promise.all(discarded.map(name => rm(join(dir, name), { force: true })))
      c.frames = names.length - discarded.length
      c.frameInterval = c.frameInterval ? c.frameInterval * 2 : 50_000
    }
    await writeFile(join(dir, at + '.jpg'), Buffer.from(bytes))
    c.frames++
  })
  const finish = (c: Capture) => c.finishing ??= (async () => {
    try {
      await c.writing
      await c.handle.close()
      if (c.bytes) await rename(join(c.dir, SCREEN_PARTIAL), join(c.dir, SCREEN_RECORDING))
      else await rm(join(c.dir, SCREEN_PARTIAL), { force: true })
    } finally {
      await c.handle.close().catch(() => {})
      capture = undefined
      c.close()
      d.changed()
    }
  })()
  ipcMain.handle('screen-recording:finish', async (e, id: unknown) => {
    const c = capture
    if (trusted(e) && c && c.id === id) await finish(c)
  })
  const attaching = new Set<string>()
  const attachable = (id: string) => d.importDuration(id) && existsSync(join(d.dir(id), 'them.wav'))
    && !existsSync(join(d.dir(id), IMPORTED_VIDEO)) && !existsSync(join(d.dir(id), SCREEN_RECORDING))
  ipcMain.handle('screen-recording:attach', async (e, id: unknown) => {
    const win = d.window()
    if (!win || !trusted(e) || !isId(id) || !attachable(id) || attaching.has(id)) return 'invalid'
    attaching.add(id)
    let staging: string | undefined
    try {
      const result = await dialog.showOpenDialog(win, {
        title: t('Attach original video'), properties: ['openFile'], filters: [{ name: 'MP4', extensions: ['mp4'] }],
      })
      if (result.canceled || !result.filePaths[0]) return 'cancelled'
      if (!attachable(id)) return 'invalid'
      staging = await mkdtemp(join(d.dir(id), '.attach-'))
      const file = join(staging, IMPORTED_VIDEO + '.part')
      const input = await open(result.filePaths[0], 'r')
      try {
        if (!await stageVideo(input, file, () => win.isDestroyed(), d.importDuration(id))) return 'invalid'
      } finally { await input.close() }
      if (!attachable(id)) return 'invalid'
      renameSync(file, join(d.dir(id), IMPORTED_VIDEO))
      d.changed()
      return 'saved'
    } catch { return 'invalid' }
    finally {
      attaching.delete(id)
      if (staging) await rm(staging, { force: true, recursive: true }).catch(() => {})
    }
  })
  ipcMain.handle('screen-recording:status', (e, id: unknown) => {
    if (!trusted(e) || !isId(id) || !d.known(id)) return null
    if (capture?.id === id && !capture.finishing) return 'recording'
    if (existsSync(join(d.dir(id), SCREEN_RECORDING))) return 'saved'
    if (existsSync(join(d.dir(id), IMPORTED_VIDEO))) return 'imported'
    return attachable(id) ? 'attachable' : null
  })

  return {
    openForMeeting() {
      if (d.recording()) return
      openRequested = true
      d.openWindow()
      d.window()?.webContents.send('screen-recording:open')
    },
    active: (id: string) => capture?.id === id && !capture.finishing,
    attaching: (id: string) => attaching.has(id),
    playback(id: string) {
      const imported = join(d.dir(id), IMPORTED_VIDEO)
      if (existsSync(imported)) return Promise.resolve(imported)
      let job = preparing.get(id)
      if (!job) {
        job = prepareScreenPlayback(d.dir(id)).catch(() => join(d.dir(id), SCREEN_RECORDING)).finally(() => preparing.delete(id))
        preparing.set(id, job)
      }
      return job
    },
    pause(id: string, paused: boolean) {
      if (capture?.id === id) send({ id, state: paused ? 'pause' : 'resume' })
    },
    stop(id: string) {
      const c = capture
      if (c?.id !== id) return
      send({ id, state: 'stop' })
      // A closed renderer cannot finalize; keep the flushed WebM data.
      const timer = setTimeout(() => void finish(c).catch(error => console.warn('screen recording finalization failed', error)), 5000)
      void c.closed.then(() => clearTimeout(timer))
    },
    async ready(id: string) {
      if (capture?.id === id) await capture.closed
      await preparing.get(id)
    },
  }
}
