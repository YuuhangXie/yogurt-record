import { app, BrowserWindow, ipcMain, net, Notification, shell } from 'electron'
import { dirname, join } from 'node:path'
import type { AppUpdater } from 'electron-updater'
import { t } from '../shared/i18n'
import type { UpdateChannel, UpdateStatus } from '../shared/types'
import { autoUpdateOn, loadSettings, updateSettings } from './settings'
import { findMirroredInstaller, findReleaseInstaller, normalizeUpdateMirror, type ReleaseInstaller } from './updateReleases'
import { downloadInstaller, launchWindowsUpdate, verifyInstaller } from './updateInstall'
import type { loadSparkleUpdater } from './sparkleUpdater'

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
let sparkle: ReturnType<typeof loadSparkleUpdater>
let installSparkleOnQuit = false
let installOnQuit = false
let windowsInstaller: string | undefined

export function cancelUpdateRestart() {
  installOnQuit = false
  installSparkleOnQuit = false
  windowsInstaller = undefined
}

/** After quit, installs a downloaded version and reopens if that was requested via Settings. */
export function finishQuit(): void {
  if (sparkle) {
    if (installSparkleOnQuit && sparkle.install()) return
    void Promise.resolve(sparkle.cancel()).then(() => app.quit())
  } else if (windowsInstaller) {
    app.once('will-quit', () => {
      const path = windowsInstaller
      windowsInstaller = undefined
      if (path) launchWindowsUpdate(path)
    })
    app.quit()
  } else if (installOnQuit && updater) updater.quitAndInstall(true, true)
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
  defaultMirror?: string
  native?: boolean
  macUpdater?: ReturnType<typeof loadSparkleUpdater>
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
  let transfer: { controller: AbortController; automatic: boolean } | undefined
  let recheckAfterTransfer = false
  let staged: { path: string; installer: ReleaseInstaller } | undefined
  let sparkleReady = false
  let installing = false
  let progress: number | undefined
  let downloadFailed = false
  let nativeChecking = false
  // Linux AppImages use electron-updater's GitHub feed. Other platforms
  // select a platform asset and can also use an optional mirror.
  const appImage = !!d.native && !d.asset && !d.fake
  const selectedChannel = (): UpdateChannel => {
    const saved = loadSettings(d.file).updateChannel
    return saved === 'stable' || saved === 'beta' ? saved : runningVersion.includes('-beta.') ? 'beta' : 'stable'
  }
  const selectedMirror = (settings = loadSettings(d.file)) =>
    settings.updateMirror === undefined ? d.defaultMirror : settings.updateMirror ?? undefined
  const status = (): UpdateStatus => {
    const settings = loadSettings(d.file)
    return { version: runningVersion, appImage, available: d.available || !!d.fake, on: autoUpdateOn(settings), channel: selectedChannel(), state, next,
      mirror: selectedMirror(settings), modelSource: settings.modelDownloadSource ?? 'auto', progress: state === 'downloading' ? progress : undefined,
      install: state === 'ready' ? staged && d.asset?.endsWith('.dmg') ? 'open' : 'restart' : undefined,
      downloadFailed, dismissed: !!next && next === dismissedVersion }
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
    if (!on && transfer?.automatic) {
      transfer.controller.abort()
    }
    set(state, next)
    if (on) check()
    return status()
  })
  ipcMain.handle('updates:set-channel', (_e, channel: unknown) => {
    // Avoid accepting a change while the native downloader owns the old channel.
    if (appImage && (nativeChecking || state === 'downloading' || state === 'ready')) return status()
    if (!(d.asset || d.fake || appImage) || (channel !== 'stable' && channel !== 'beta') || selectedChannel() === channel) return status()
    updateSettings(d.file, { updateChannel: channel, lastUpdateCheck: undefined })
    pending?.abort()
    pending = undefined
    if (channel === 'stable' && installer?.beta) {
      transfer?.controller.abort()
      recheckAfterTransfer = !!transfer
      staged = undefined
      if (sparkleReady) void sparkle?.cancel()
      sparkleReady = false
      cancelUpdateRestart()
      installer = undefined
      set('idle')
    }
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
  ipcMain.handle('updates:set-mirror', (_e, raw: unknown) => {
    if (!(d.asset || d.fake) || typeof raw !== 'string' || raw.length > 2048) throw new Error('Invalid update mirror')
    const mirror = raw.trim() ? normalizeUpdateMirror(raw) : null
    updateSettings(d.file, { updateMirror: mirror === d.defaultMirror ? undefined : mirror, lastUpdateCheck: undefined })
    pending?.abort()
    pending = undefined
    if (!d.fake && !transfer && !nativeChecking && state !== 'ready') check(true)
    else set(state, next)
    return status()
  })
  ipcMain.handle('updates:set-model-source', (_e, source: unknown) => {
    if (source === 'auto' || source === 'official' || source === 'mirror') {
      updateSettings(d.file, { modelDownloadSource: source })
      set(state, next)
    }
    return status()
  })
  ipcMain.handle('updates:check', () => { check(true) })
  ipcMain.handle('updates:download', () => download(false))
  ipcMain.handle('updates:later', () => {
    if (state !== 'ready' || !next) return
    dismissedVersion = next
    set(state, next)
  })
  ipcMain.handle('updates:restart', () => {
    if (state !== 'ready' || d.recording() || installing) return false
    // fake mode: as if Yogurt came back on the new version
    if (d.fake) {
      d.fake.restarted()
      runningVersion = d.fake.version
      next = undefined
      set('latest')
      return true
    }
    if (staged) return installDownloaded(staged)
    if (sparkleReady) {
      installSparkleOnQuit = true
      app.quit()
      return true
    }
    if (!updater) return false
    installOnQuit = true
    app.quit()
    return true
  })
  async function installDownloaded(ready: NonNullable<typeof staged>): Promise<boolean> {
    installing = true
    try {
      if (!await verifyInstaller(ready.path, ready.installer)) {
        if (staged === ready) {
          staged = undefined
          downloadFailed = true
          set('available', ready.installer.version)
        }
        return false
      }
      if (staged !== ready || d.recording()) return false
      if (d.asset?.endsWith('.dmg')) return await shell.openPath(ready.path) === ''
      windowsInstaller = ready.path
      app.quit()
      return true
    } catch { return false }
    finally { installing = false }
  }
  async function download(automatic: boolean): Promise<boolean> {
    if (state !== 'available' || !installer || !d.asset || transfer) return false
    const release = installer
    const current = { controller: new AbortController(), automatic }
    transfer = current
    progress = 0
    downloadFailed = false
    set('downloading', release.version)
    try {
      const report = (percent: number) => {
        if (transfer !== current || percent === progress) return
        progress = percent
        set('downloading', release.version)
      }
      if (sparkle) {
        await sparkle.download(release, current.controller.signal, report)
        if (transfer !== current || current.controller.signal.aborted) return false
        sparkleReady = true
        set('ready', release.version)
        return true
      }
      const path = await downloadInstaller({ installer: release, asset: d.asset, root: join(dirname(d.file), 'update-downloads'),
        mirror: selectedMirror(), signal: current.controller.signal, fetch: (url, init) => net.fetch(url, init),
        progress: p => report(Math.min(99, Math.floor(p.fraction * 100))) })
      if (transfer !== current || current.controller.signal.aborted) return false
      staged = { path, installer: release }
      set('ready', release.version)
      return true
    } catch (err) {
      if (transfer === current && !current.controller.signal.aborted) {
        console.warn('Could not download the update', err instanceof Error ? err.message : err)
        downloadFailed = true
        set('available', release.version)
      }
      return false
    } finally {
      if (transfer === current) {
        transfer = undefined
        if (current.controller.signal.aborted && installer === release) set('available', release.version)
        if (recheckAfterTransfer) { recheckAfterTransfer = false; check() }
      }
    }
  }
  const nativeFallback = (s: 'latest' | 'error') => {
    nativeChecking = false
    if (installer) set('available', installer.version)
    else set(s)
  }
  const checkNative = () => {
    if (!updater) return
    nativeChecking = true
    if (appImage) updater.allowPrerelease = selectedChannel() === 'beta'
    void updater.checkForUpdates().then(result => {
      if (result === null && nativeChecking) nativeFallback('error')
    }).catch(() => { if (nativeChecking) nativeFallback('error') })
  }
  const check = (manual = false) => {
    if (!d.available || d.fake || nativeChecking || pending || transfer || state === 'ready' || state === 'downloading') return
    if (!manual && !autoUpdateOn(loadSettings(d.file))) return
    if (d.asset) void checkRelease(d.asset)
    else checkNative()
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
    downloadFailed = false
    set('checking')
    try {
      const fetchRelease = (url: string, init: RequestInit) => net.fetch(url, init)
      const channel = selectedChannel(), mirror = selectedMirror()
      const timeout = (ms: number) => AbortSignal.any([request.signal, AbortSignal.timeout(ms)])
      const mirrored = mirror ? await findMirroredInstaller(fetchRelease, runningVersion, channel, asset, mirror, timeout(8_000)).catch(() => undefined) : undefined
      if (pending !== request) return
      const result = mirrored?.state === 'available' ? mirrored
        : await findReleaseInstaller(fetchRelease, runningVersion, channel, asset, timeout(20_000)).catch(error => {
          if (mirrored?.state === 'latest') return mirrored
          throw error
        })
      if (pending !== request) return
      checked()
      if (result.state !== 'available') {
        set(result.state)
        return
      }
      installer = result.installer
      if (updater && !installer.beta && !installer.mirror && autoUpdateOn(loadSettings(d.file))) checkNative()
      else {
        set('available', installer.version)
        if (autoUpdateOn(loadSettings(d.file))) void download(true)
      }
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
  sparkle = d.macUpdater

  // loaded here: it reads Electron's app as it loads, which tests don't have
  if (!sparkle && d.native !== false) {
    updater = (await import('electron-updater')).default.autoUpdater
    updater.autoDownload = true
    updater.autoInstallOnAppQuit = autoUpdateOn(loadSettings(d.file))
    updater.allowPrerelease = appImage && selectedChannel() === 'beta'
    updater.allowDowngrade = false
    updater.logger = null
    updater.on('checking-for-update', () => set('checking'))
    updater.on('update-not-available', () => { checked(); nativeFallback('latest') })
    updater.on('update-available', (info) => { checked(); progress = 0; set('downloading', info.version) })
    updater.on('download-progress', info => {
      const percent = Math.min(99, Math.floor(info.percent))
      if (state === 'downloading' && progress !== percent) { progress = percent; set(state, next) }
    })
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
