import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron as electron, expect, test } from '@playwright/test'

for (const [appName, os, room] of [
  ['腾讯会议', process.platform, { tencentRoom: true }],
  ['飞书', 'win32', { roomApps: ['feishu.exe'] }],
  ['飞书', 'darwin', { roomApps: ['com.electron.lark'] }],
] as const) test(`a muted ${appName} room on ${os} offers recording choices and opens the window picker without starting`, { tag: '@windows' }, async () => {
  test.skip(process.platform !== 'darwin' && process.platform !== 'win32', 'Tencent Meeting detection is on macOS and Windows')
  const profile = mkdtempSync(join(tmpdir(), 'yogurt-tencent-reminder-'))
  const app = await electron.launch({
    args: [join(import.meta.dirname, '../out/main/index.js')],
    env: { ...process.env, YOGURT_USER_DATA: profile, YOGURT_FAKE: '1', YOGURT_FAKE_PLATFORM: os },
  })
  try {
    const page = await app.firstWindow()
    await expect(page.getByTestId('home')).toBeVisible()
    await page.evaluate(() => window.yogurt.settings.setLanguage('zh-CN'))
    await app.evaluate((_, room) => (globalThis as any).__fake__.signals({ ...room, micApps: [], events: [] }), room)
    await expect.poll(() => app.windows().some(window => window.url().includes('#prompt'))).toBe(true)
    const prompt = app.windows().find(window => window.url().includes('#prompt'))!
    await expect(prompt.getByTestId('prompt-heading')).toHaveText('录制这场会议？')
    await expect(prompt.getByTestId('prompt-title')).toHaveText(appName)
    await expect(prompt.getByTestId('prompt-take-notes')).toHaveText('仅录音')
    await prompt.getByRole('button', { name: '录屏并录音' }).click()
    const picker = page.getByTestId('screen-recording-picker')
    await expect(picker.getByRole('combobox', { name: '录制来源', exact: true })).toHaveValue('window')
    await expect(page.getByTestId('note-stop')).toHaveCount(0)
    await picker.getByRole('button', { name: '取消' }).click()
    await expect(picker).toHaveCount(0)
    await app.evaluate(() => (globalThis as any).__fake__.advance())
    expect(app.windows().filter(window => window.url().includes('#prompt'))).toHaveLength(0)
  } finally {
    await app.close()
    rmSync(profile, { recursive: true, force: true })
  }
})
