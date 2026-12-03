// Settings can show pairing while the companion is idle, without unlocking its identity.
import { ipcMain, shell } from 'electron'
import type { CompanionStatus } from '../../shared/companion'
import type { Companion } from './index'

type Bridge = Pick<Companion, 'status' | 'onStatus' | 'startPairing' | 'cancelPairing' | 'unpair'>
const idle: CompanionStatus = { paired: null, pairing: null, pairingClosed: null, error: null, connected: false, syncing: false }

export function hookCompanion(d: { start?: () => Promise<Bridge | undefined>; reconnect?: boolean; send: (s: CompanionStatus) => void }) {
  let ready: Promise<Bridge | undefined> | undefined
  const start = () => ready ??= d.start?.().catch(() => undefined).then((c) => {
    if (c) c.onStatus(d.send)
    else ready = undefined
    return c
  })
  const inactive = d.start ? idle : null
  ipcMain.handle('companion:open-network-settings', async () => {
    // shortcut: the Local Network anchor is unverified; use the parent pane until macOS supports a confirmed anchor.
    if (process.platform === 'darwin') await shell.openExternal('x-apple.systempreferences:com.apple.preference.security')
  })
  ipcMain.handle('companion:status', async () => (await ready)?.status() ?? inactive)
  // the code itself is in the status; a failure's reason too (keychain, listen)
  ipcMain.handle('companion:start-pairing', async () => {
    const c = await start()
    if (!c) return { ok: false, status: inactive }
    try { await c.startPairing(); return { ok: true, status: c.status() } } catch { return { ok: false, status: c.status() } }
  })
  // a failure answers the status as it is, so the window shows what is true rather than an error it can't place
  ipcMain.handle('companion:cancel-pairing', async () => { const c = await ready; await c?.cancelPairing().catch(() => {}); return c?.status() ?? inactive })
  ipcMain.handle('companion:unpair', async () => { const c = await ready; await c?.unpair().catch(() => {}); return c?.status() ?? inactive })
  if (d.reconnect) void start()
}
