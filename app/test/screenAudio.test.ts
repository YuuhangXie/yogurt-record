import { expect, it, vi } from 'vitest'
import { screenAudio } from '../src/main/screenAudio'
import { captureArgs, FrameParser, encodeFrame } from '../src/main/capture'
import { WidgetModel } from '../src/main/widgetModel'
import { recoverScreenRecording } from '../src/main/screenPlayback'
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

it('limits application capture to an actual selected window on a supported Windows build', async () => {
  const pid = vi.fn(async () => 456)
  const select = (id: string, version = '10.0.22631') =>
    screenAudio(id, { mode: 'app', microphone: false }, '', 'win32', version, pid)
  expect(await select('screen:123:0')).toBeNull()
  expect(await select('window:123:0', '10.0.19045')).toBeNull()
  expect(await select('window:0:0')).toBeNull()
  expect(pid).not.toHaveBeenCalled()
  const scope = await select('window:123:0')
  expect(scope).toEqual({ microphone: false, system: '123:456' })
  expect(captureArgs('dir', { systemAudio: scope!.system, micMuted: true })).toEqual(['record', '--dir', 'dir', '--system-audio', '123:456', '--mic-muted'])
  pid.mockRejectedValueOnce(new Error('gone'))
  expect(await select('window:123:0')).toBeNull()
  expect(await screenAudio('screen:1:0', { mode: 'off', microphone: true }, '', 'win32')).toEqual({ system: 'off', microphone: true })
})

it('shows durable write failures ahead of live transcript hints and across stop', () => {
  const w = new WidgetModel('win32')
  w.start({ id: 'x', title: '', startedAt: 0 })
  w.warn('low-disk')
  expect(w.view(1)?.note?.text).toContain('1 GB')
  w.warn('disk-ok')
  expect(w.view(2)?.note).toBeNull()
  for (const code of ['app-audio-unavailable', 'mic-write-failed', 'system-write-failed'] as const) {
    const parser = new FrameParser()
    expect(parser.push(encodeFrame({ t: 'warn', code }))).toEqual([{ t: 'warn', code }])
    w.warn(code)
    expect(w.view(3)?.note?.text).toContain(code.startsWith('app') ? 'excluded' : 'failed to save')
  }
  w.warn('live-paused')
  w.stop(5)
  expect(w.view(60000)?.note?.text).toContain('Both audio tracks')
  w.start({ id: 'y', title: '', startedAt: 0 })
  expect(w.view(1)?.note).toBeNull()
})

it('retains broken partials and never replaces saved video', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'screen-recovery-'))
  try {
    const part = join(dir, 'screen.webm.part'), saved = join(dir, 'screen.webm')
    writeFileSync(part, 'partial')
    expect(await recoverScreenRecording(dir)).toBe(false)
    writeFileSync(saved, 'original')
    expect(await recoverScreenRecording(dir)).toBe(false)
    expect(readFileSync(saved, 'utf8')).toBe('original')
    expect(readFileSync(part, 'utf8')).toBe('partial')
  } finally { rmSync(dir, { recursive: true, force: true }) }
})
