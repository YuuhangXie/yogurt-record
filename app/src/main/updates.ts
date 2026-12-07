import { app, BrowserWindow, ipcMain, net, Notification, shell } from 'electron'
import type { AppUpdater } from 'electron-updater'
import { t } from '../shared/i18n'
import type { UpdateChannel, UpdateStatus } from '../shared/types'
import { autoUpdateOn, loadSettings, updateSettings } from './settings'
import { findReleaseInstaller, type ReleaseInstaller } from './updateReleases'

const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS
/** how often a running copy asks itself whether today's check is due */
const TICK_MS = 15 * 60 * 1000

/**
 * Due when it never checked, on a later UTC day (once this copy's jitter, under an hour, has
 * passed, so copies don't all ask GitHub at midnight), after more than 24 h, or when the saved time is in the future
 * (the clock went back: that time can't be trusted, and waiting for it could mean weeks without updates).
 */
export function updateCheckDue(o: { now: number; last: number | undefined; jitterMs: number; on: boolean }): boolean {
  if (!o.on) return false
  const last = o.last
  if (typeof last !== 'number' || !Number.isFinite(last) || last > o.now || o.now - last >= DAY_MS) return true
  const today = Math.floor(o.now / DAY_MS) * DAY_MS
  return last < today && o.now >= today + Math.min(Math.max(o.jitterMs, 0), HOUR_MS - 1)
}

/**
 * Published installers and signed update feeds check GitHub Releases.
 * Developer profiles and temporary preview builds are excluded. On Linux only AppImage has a feed.
 */
export function updatesOn(o: { packaged: boolean; fake: boolean; profile: boolean; feed: boolean; platform?: string; appImage?: boolean; preview?: boolean }): boolean {
  return o.packaged && !o.fake && !o.profile && o.feed && !o.preview && (o.platform !== 'linux' || !!o.appImage)
}

/** Build metadata is stamped in the packaged package.json by the release workflow. */
export function updateBuild(packageJson: string): { disabled: boolean; published: boolean; native: boolean } {
  try {
    const build = JSON.parse(packageJson)
    const disabled = build.yogurtPreview === true || build.yogurtPrivateRelease === true
    const published = !disabled && build.yogurtPublishedRelease === true
    return { disabled, published, native: published && build.yogurtNativeUpdate === true }
  } catch { return { disabled: false, published: false, native: false } }
}

let updater: AppUpdater | undefined
let installOnQuit = false

/** After quit, installs a downloaded version and reopens if that was requested via Settings. */
export function finishQuit(): void {
  if (installOnQuit && updater) updater.quitAndInstall(true, true)
  else app.quit()
}

/**
 * Settings → Updates: the version, what the updater is doing, the on/off switch, and Restart Yogurt once a version is ready.
 * available: false in a build that never updates (see updatesOn); Settings then shows only the version.
 * DOES NOT WORK WHILE RECORDING.
 */
export async function hookUpdates(d: {
  file: string
  available: boolean
  asset?: string
  native?: boolean
  recording(): boolean
  quiet?(): boolean
  fake?: { version: string; restarted(): void }
  now?(): number
  jitterMs?: number
}): Promise<void> {
  const now = d.now ?? Date.now
  const jitterMs = d.jitterMs ?? Math.floor(Math.random() * HOUR_MS)
  let runningVersion = app.getVersion()
  let state: UpdateStatus['state'] = 'idle'
  let next: string | undefined, dismissedVersion: string | undefined
  let installer: ReleaseInstaller | undefined
  let pending: AbortController | undefined
  let nativeChecking = false
  const selectedChannel = (): UpdateChannel => {
    const saved = loadSettings(d.file).updateChannel
    return saved === 'stable' || saved === 'beta' ? saved : runningVersion.includes('-beta.') ? 'beta' : 'stable'
  }
  const status = (): UpdateStatus => {
    const on = autoUpdateOn(loadSettings(d.file))
    return { version: runningVersion, available: d.available || !!d.fake, on, channel: selectedChannel(), state, next, dismissed: !!next && next === dismissedVersion }
  }
  const set = (s: UpdateStatus['state'], version?: string) => {
    state = s
    next = version
    for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send('updates:status', status())
  }

  ipcMain.handle('updates:status', status)
  ipcMain.handle('updates:set', (_e, on: unknown) => {
    if (typeof on !== 'boolean') return status()
    updateSettings(d.file, { autoUpdate: on ? undefined : false })
    // off means off: a version that already downloaded doesn't install on quit either (Restart Yogurt still can)
    if (updater) updater.autoInstallOnAppQuit = on
    set(state, next)
    if (on) check()
    return status()
  })
  ipcMain.handle('updates:set-channel', (_e, channel: unknown) => {
    if (!(d.asset || d.fake) || (channel !== 'stable' && channel !== 'beta') || selectedChannel() === channel) return status()
    updateSettings(d.file, { updateChannel: channel, lastUpdateCheck: undefined })
    pending?.abort()
    pending = undefined
    // A signed stable download already in progress is valid in either channel.
    if (!d.fake && state !== 'ready' && state !== 'downloading' && !(state === 'checking' && nativeChecking)) {
      installer = undefined
      set('idle')
      check()
    } else {
      set(state, next)
    }
    return status()
  })
  ipcMain.handle('updates:check', () => { check(true) })
  ipcMain.handle('updates:download', async () => {
    if (state !== 'available' || !installer) return false
    try {
      await shell.openExternal(installer.url)
      return true
    } catch { return false }
  })
  ipcMain.handle('updates:later', () => {
    if (state !== 'ready' || !next) return
    dismissedVersion = next
    set(state, next)
  })
  ipcMain.handle('updates:restart', () => {
    if (state !== 'ready' || d.recording()) return false
    // fake mode: as if Yogurt came back on the new version
    if (d.fake) {
      d.fake.restarted()
      runningVersion = d.fake.version
      next = undefined
      set('latest')
      return true
    }
    installOnQuit = true
    app.quit()
    return true
  })
  const nativeFallback = (s: 'latest' | 'error') => {
    nativeChecking = false
    if (installer) set('available', installer.version)
    else set(s)
  }
  const checkNative = () => {
    if (!updater) return
    nativeChecking = true
    void updater.checkForUpdates().then(result => {
      if (result === null && nativeChecking) nativeFallback('error')
    }).catch(() => { if (nativeChecking) nativeFallback('error') })
  }
  const check = (manual = false) => {
    if (!d.available || d.fake || nativeChecking || pending || state === 'ready' || state === 'downloading') return
    if (!manual && !autoUpdateOn(loadSettings(d.file))) return
    if (d.asset) void checkRelease(d.asset)
    else if (autoUpdateOn(loadSettings(d.file))) checkNative()
  }
  const checkIfDue = () => {
    const s = loadSettings(d.file)
    if (state !== 'checking' && updateCheckDue({ now: now(), last: s.lastUpdateCheck, jitterMs, on: autoUpdateOn(s) })) check()
  }
  // A failed request is retried on a later tick.
  const checked = () => updateSettings(d.file, { lastUpdateCheck: now() })
  const checkRelease = async (asset: string) => {
    const request = new AbortController()
    pending = request
    installer = undefined
    set('checking')
    try {
      const result = await findReleaseInstaller((url, init) => net.fetch(url, init), runningVersion, selectedChannel(), asset,
        AbortSignal.any([request.signal, AbortSignal.timeout(20_000)]))
      if (pending !== request) return
      checked()
      if (result.state !== 'available') {
        set(result.state)
        return
      }
      installer = result.installer
      if (updater && !installer.beta && autoUpdateOn(loadSettings(d.file))) checkNative()
      else set('available', installer.version)
    } catch (err) {
      if (pending !== request) return
      console.warn('checking GitHub releases failed', err)
      set('error')
    } finally {
      if (pending === request) pending = undefined
    }
  }
  if (d.fake) { set('ready', d.fake.version); return }
  if (!d.available) return

  // loaded here: it reads Electron's app as it loads, which tests don't have
  if (d.native !== false) {
    updater = (await import('electron-updater')).default.autoUpdater
    updater.autoDownload = true
    updater.autoInstallOnAppQuit = autoUpdateOn(loadSettings(d.file))
    updater.allowPrerelease = false
    updater.allowDowngrade = false
    updater.logger = null
    updater.on('checking-for-update', () => set('checking'))
    updater.on('update-not-available', () => { checked(); nativeFallback('latest') })
    updater.on('update-available', (info) => { checked(); set('downloading', info.version) })
    updater.on('update-downloaded', (info) => {
      nativeChecking = false
      set('ready', info.version)
      if (!updater?.autoInstallOnAppQuit || !Notification.isSupported() || d.quiet?.()) return
      new Notification({ title: t('Yogurt {version} is ready', { version: info.version }), body: t('It installs the next time you quit Yogurt.') }).show()
    })
    updater.on('error', (err) => {
      console.warn('checking for a new version failed', err.message)
      nativeFallback('error')
    })
  }
  setTimeout(checkIfDue, 30_000)
  setInterval(checkIfDue, TICK_MS)
}
