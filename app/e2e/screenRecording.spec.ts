import { mkdtempSync, readdirSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron as electron, expect, test } from '@playwright/test'

test('selects a window, saves a video beside the audio and plays it from the note', { tag: '@windows' }, async () => {
  test.skip(process.platform !== 'darwin' && process.platform !== 'win32', 'screen recording is offered on macOS and Windows')
  const profile = mkdtempSync(join(tmpdir(), 'yogurt-screen-recording-'))
  const app = await electron.launch({
    args: [join(import.meta.dirname, '../out/main/index.js')],
    env: { ...process.env, YOGURT_USER_DATA: profile, YOGURT_FAKE: '1' },
  })
  try {
    const page = await app.firstWindow()
    await page.evaluate(() => {
      // Keep the renderer, MediaRecorder, IPC, and playback real without reading the test runner's display.
      navigator.mediaDevices.getDisplayMedia = async () => {
        const canvas = document.createElement('canvas')
        canvas.width = 640
        canvas.height = 360
        const context = canvas.getContext('2d')!
        const stream = canvas.captureStream(15)
        let frame = 0
        const timer = setInterval(() => {
          if (!stream.active) { clearInterval(timer); return }
          context.fillStyle = frame++ % 2 ? '#293867' : '#284942'
          context.fillRect(0, 0, canvas.width, canvas.height)
          context.fillStyle = 'white'
          context.font = '36px sans-serif'
          context.fillText('Release plan', 20, 60)
        }, 67)
        return stream
      }
    })
    await page.getByTestId('recording-choices').click()
    await page.getByTestId('recording-screen').click()
    const picker = page.getByTestId('screen-recording-picker')
    const start = picker.getByRole('button', { name: 'Record', exact: true })
    await expect(picker.getByRole('button', { name: 'Display 1' })).toBeVisible()
    await expect(start).toBeDisabled()
    await picker.getByRole('combobox', { name: 'Recording source' }).selectOption('window')
    await picker.getByRole('button', { name: 'Shared window' }).click()
    await start.click()
    const stop = page.getByTestId('note-stop')
    await expect(stop).toBeVisible()
    await expect(page.getByTestId('meeting-video-recording')).toBeVisible()
    const recordings = join(profile, 'meetings')
    await expect.poll(() => {
      try { return statSync(join(recordings, readdirSync(recordings)[0], 'screen.webm.part')).size }
      catch { return 0 }
    }).toBeGreaterThan(0)
    await stop.click()
    const open = page.getByTestId('meeting-video')
    await expect(open).toBeVisible()
    expect(statSync(join(recordings, readdirSync(recordings)[0], 'screen.webm')).size).toBeGreaterThan(0)
    await open.click()
    const video = page.getByTestId('meeting-video-player').locator('video')
    await expect.poll(() => video.evaluate(element => (element as HTMLVideoElement).videoWidth)).toBe(640)
    await video.evaluate(element => (element as HTMLVideoElement).play())
    await expect.poll(() => video.evaluate(element => (element as HTMLVideoElement).currentTime)).toBeGreaterThan(0)
  } finally {
    await app.close()
    rmSync(profile, { recursive: true, force: true })
  }
})
