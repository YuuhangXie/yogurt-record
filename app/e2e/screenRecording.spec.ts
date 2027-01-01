import { mkdtempSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron as electron, expect, test } from '@playwright/test'

test('records a window with live text, then plays the indexed video with captions', { tag: '@windows' }, async () => {
  test.setTimeout(100_000)
  test.skip(process.platform !== 'darwin' && process.platform !== 'win32', 'screen recording is offered on macOS and Windows')
  const profile = mkdtempSync(join(tmpdir(), 'yogurt-screen-recording-'))
  const app = await electron.launch({
    args: [join(import.meta.dirname, '../out/main/index.js')],
    env: { ...process.env, YOGURT_USER_DATA: profile, YOGURT_FAKE: '1', YOGURT_EXPORT_PATH: join(profile, 'meeting.mp4') },
  })
  let closed = false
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
    await expect(picker.getByText('Yogurt transcribes while you record.')).toBeVisible()
    await expect(picker.getByRole('button', { name: 'Display 1' })).toBeVisible()
    await expect(start).toBeDisabled()
    await picker.getByRole('combobox', { name: 'Recording source' }).selectOption('window')
    await picker.getByRole('button', { name: 'Shared window' }).click()
    if (process.platform === 'win32') {
      await picker.getByRole('button', { name: 'Test audio for 5 seconds' }).click()
      await expect(start).toBeDisabled()
      await expect(picker.getByRole('meter')).toHaveCount(2)
      await expect(picker.getByRole('button', { name: 'Listen', exact: true }).first()).toBeVisible({ timeout: 15_000 })
      await expect(page.getByTestId('note-stop')).toHaveCount(0)
    }
    await picker.getByLabel('Expected speakers').fill('3')
    await start.click()
    const stop = page.getByTestId('note-stop')
    await expect(stop).toBeVisible()
    await expect(page.getByTestId('meeting-video-recording')).toBeVisible()
    await page.getByTestId('speaker-group-settings').click()
    const speakers = page.getByRole('dialog', { name: 'Speaker groups' })
    await expect(speakers.getByLabel('Expected speakers')).toHaveValue('3')
    await speakers.getByLabel('Expected speakers').fill('2')
    await speakers.getByRole('button', { name: 'Save' }).click()
    await expect(speakers.getByRole('button', { name: 'Save' })).toBeDisabled()
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('note-transcript-toggle')).toHaveAttribute('aria-selected', 'true')
    await expect(page.getByTestId('transcript-line').first()).toBeVisible({ timeout: 20_000 })
    const recordings = join(profile, 'meetings')
    await expect.poll(() => {
      try { return statSync(join(recordings, readdirSync(recordings)[0], 'screen.webm.part')).size }
      catch { return 0 }
    }).toBeGreaterThan(0)
    await stop.click()
    const open = page.getByTestId('meeting-video')
    await expect(open).toBeVisible()
    expect(statSync(join(recordings, readdirSync(recordings)[0], 'screen.webm')).size).toBeGreaterThan(0)
    await expect(page.getByRole('tab', { name: 'Summary' })).toHaveAttribute('aria-selected', 'true')
    await page.getByTestId('note-transcript-toggle').click()
    const firstLine = page.getByTestId('transcript-line').first()
    const track = await firstLine.getAttribute('data-track')
    const startMs = Number(await firstLine.getAttribute('data-start'))
    const endMs = await page.evaluate(async ({ id, startMs, track }) =>
      (await window.yogurt.transcript.get(id)).find(line => line.startMs === startMs && line.track === track)?.endMs,
    { id: readdirSync(recordings)[0], startMs, track })
    expect(endMs).toBeGreaterThan(startMs)
    const audio = page.getByTestId(`player-audio-${track}`)
    await expect.poll(() => audio.evaluate(node => (node as HTMLAudioElement).duration)).toBeGreaterThan(endMs! / 1000)
    await audio.evaluate(node => {
      node.addEventListener('playing', () => { (node as HTMLElement).dataset.playedPreview = 'true' }, { once: true })
    })
    await page.getByTestId('transcript-review-toggle').click()
    await page.getByTestId('transcript-review-edit').first().click()
    await expect(page.getByTestId('transcript-review-input')).toBeFocused()
    await expect(audio).not.toHaveAttribute('data-played-preview', 'true')
    await page.getByTestId('transcript-review-listen').first().click()
    await expect(audio).toHaveAttribute('data-played-preview', 'true')
    await expect.poll(() => audio.evaluate(node => (node as HTMLAudioElement).paused),
      { timeout: endMs! - startMs + 3000, intervals: [100, 200] }).toBe(true)
    expect(await audio.evaluate(node => (node as HTMLAudioElement).currentTime)).toBeCloseTo(endMs! / 1000, 1)
    await page.getByTestId('transcript-review-toggle').click()
    await open.click()
    const video = page.getByTestId('meeting-video-player').locator('video')
    await expect.poll(() => video.evaluate(element => (element as HTMLVideoElement).videoWidth)).toBe(640)
    await expect.poll(() => video.evaluate(element => Number.isFinite((element as HTMLVideoElement).duration))).toBe(true)
    const subtitles = page.getByTestId('meeting-video-player').getByRole('button', { name: 'Subtitles' })
    await expect(subtitles).toHaveAttribute('aria-pressed', 'true')
    expect(await video.evaluate(element => (element as HTMLVideoElement).textTracks[0].cues?.length ?? 0)).toBeGreaterThan(0)
    await subtitles.click()
    await expect(subtitles).toHaveAttribute('aria-pressed', 'false')
    await video.evaluate(element => { const v = element as HTMLVideoElement; v.currentTime = v.duration / 2 })
    await expect.poll(() => video.evaluate(element => { const v = element as HTMLVideoElement; return !v.seeking && Math.abs(v.currentTime - v.duration / 2) < 0.2 })).toBe(true)
    await video.evaluate(element => (element as HTMLVideoElement).play())
    await expect.poll(() => video.evaluate(element => (element as HTMLVideoElement).currentTime)).toBeGreaterThan(0)
    await page.getByRole('button', { name: 'Export MP4' }).click()
    await page.getByRole('button', { name: 'Save video' }).click()
    await expect(page.getByText('Video exported.')).toBeVisible({ timeout: 16000 })
    const { Input, FilePathSource, MP4 } = await import('mediabunny')
    const output = new Input({ source: new FilePathSource(join(profile, 'meeting.mp4')), formats: [MP4] })
    try {
      expect(await (await output.getPrimaryVideoTrack())?.getCodec()).toBe('avc')
      expect(await (await output.getPrimaryAudioTrack())?.getCodec()).toBe('aac')
    } finally { output.dispose() }
    await app.close()
    closed = true
    const dir = join(recordings, readdirSync(recordings)[0])
    renameSync(join(dir, 'screen.webm'), join(dir, 'screen.webm.part'))
    const restart = await electron.launch({ args: [join(import.meta.dirname, '../out/main/index.js')],
      env: { ...process.env, YOGURT_USER_DATA: profile, YOGURT_FAKE: '1' } })
    try {
      const reopened = await restart.firstWindow()
      await expect.poll(() => readdirSync(dir)).toContain('screen.webm')
      expect(readdirSync(dir)).not.toContain('screen.webm.part')
      // Reimport a real H.264/AAC recording without relying on a binary fixture.
      await restart.evaluate(({ dialog }, path) => {
        Object.assign(dialog, { showOpenDialog: async () => ({ canceled: false, filePaths: [path] }) })
      }, join(profile, 'meeting.mp4'))
      const imported = await reopened.evaluate(async () => {
        const upload = window.yogurt.audioUpload
        const file = await upload.pick()
        if (!file) throw new Error('No recording')
        await upload.start(file.token, 'Imported meeting', Date.now() - 60000, null)
        window.yogurt.nav.go('/note/' + file.token)
        return file.token
      })
      const mp4 = join(recordings, imported, 'imported.mp4')
      expect(statSync(mp4).size).toBe(statSync(join(profile, 'meeting.mp4')).size)
      await reopened.getByTestId('meeting-video').click()
      const player = reopened.getByTestId('meeting-video-player').locator('video')
      await expect.poll(() => player.evaluate(node => (node as HTMLVideoElement).videoWidth)).toBe(640)
      await expect.poll(() => player.evaluate(node => (node as HTMLVideoElement).duration)).toBeGreaterThan(0)
    } finally { await restart.close() }
  } finally {
    if (!closed) await app.close()
    rmSync(profile, { recursive: true, force: true })
  }
})

test('opens the workspace and saves audio during model setup', { tag: '@windows' }, async () => {
  const profile = mkdtempSync(join(tmpdir(), 'yogurt-record-early-'))
  const app = await electron.launch({ args: [join(import.meta.dirname, '../out/main/index.js')],
    env: { ...process.env, YOGURT_USER_DATA: profile, YOGURT_FAKE: '1', YOGURT_FAKE_STEP_MS: '60000' } })
  try {
    const page = await app.firstWindow()
    await page.getByTestId('setup-enter').click()
    await expect(page.getByTestId('workspace-model-progress')).toBeVisible()
    await page.getByTestId('recording-choices').click()
    await page.getByTestId('recording-unattached').click()
    await expect(page.getByTestId('note-stop')).toBeVisible()
    const root = join(profile, 'meetings')
    await expect.poll(() => readdirSync(root).length).toBeGreaterThan(0)
    await page.getByTestId('note-stop').click()
    await expect.poll(() => readdirSync(join(root, readdirSync(root)[0])).some(name => name.endsWith('.wav'))).toBe(true)
  } finally {
    await app.close()
    rmSync(profile, { recursive: true, force: true })
  }
})
