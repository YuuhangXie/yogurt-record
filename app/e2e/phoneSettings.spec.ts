import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { _electron as electron, expect, test } from '@playwright/test'
import { openFromCorner } from './cornerNavigation'

test('opening Settings leaves an unpaired iPhone companion dormant', async () => {
  test.skip(process.platform !== 'darwin', 'iPhone settings are available on macOS')
  const profile = mkdtempSync(join(tmpdir(), 'yogurt-phone-settings-'))
  const app = await electron.launch({
    args: ['--use-mock-keychain', join(import.meta.dirname, '../out/main/index.js')],
    env: { ...process.env, YOGURT_USER_DATA: profile, YOGURT_FAKE: '1', YOGURT_FAKE_COMPANION: '1' },
  })
  try {
    const page = await app.firstWindow()
    await openFromCorner(page, 'settings-open', 'connections')
    await expect(page.getByTestId('phone-pair')).toBeEnabled()
    expect(existsSync(join(profile, 'companion.json'))).toBe(false)
  } finally {
    await app.close()
    rmSync(profile, { recursive: true, force: true })
  }
})
