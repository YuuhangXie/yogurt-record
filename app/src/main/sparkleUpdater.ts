import { existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { officialInstallerUrl, type ReleaseInstaller } from './updateReleases'

type Event = 'progress' | 'ready' | 'cancelled' | 'error'
type Bridge = {
  start(url: string, version: string, notify: (event: Event, value: string | number) => void): boolean
  cancel(): void
  install(): boolean
}

export function sparkleFeeds(release: ReleaseInstaller): string[] {
  const official = officialInstallerUrl(release.version, 'sparkle-github.xml')
  return release.mirror ? [new URL('sparkle.xml', release.url).href, official] : [official]
}

export function createSparkleUpdater(bridge: Bridge) {
  // A verified update can be waiting in Sparkle's installer even after its download resolves.
  let session: Promise<void> | undefined

  async function stage(url: string, version: string, signal: AbortSignal, progress: (percent: number) => void): Promise<void> {
    await session
    signal.throwIfAborted()
    return new Promise((resolve, reject) => {
      const abort = () => bridge.cancel()
      let complete: () => void
      session = new Promise<void>(resolveSession => { complete = resolveSession })
      const settled = () => {
        signal.removeEventListener('abort', abort)
        session = undefined
        complete()
      }
      const started = bridge.start(url, version, (event, value) => {
        if (event === 'progress') {
          if (typeof value === 'number' && !signal.aborted) progress(Math.floor(value))
        } else if (event === 'ready' && !signal.aborted) {
          signal.removeEventListener('abort', abort)
          resolve()
        } else if (event === 'ready') {
          bridge.cancel()
        } else {
          settled()
          reject(signal.aborted ? signal.reason : new Error(String(value || 'Sparkle cancelled the update')))
        }
      })
      if (started) signal.addEventListener('abort', abort, { once: true })
      else {
        settled()
        reject(new Error('Sparkle is busy'))
      }
    })
  }

  return {
    async download(release: ReleaseInstaller, signal: AbortSignal, progress: (percent: number) => void) {
      const feeds = sparkleFeeds(release)
      for (const feed of feeds) {
        try { return await stage(feed, release.version, signal, progress) }
        catch (error) {
          if (signal.aborted || feed === feeds.at(-1)) throw error
          progress(0)
        }
      }
    },
    cancel() {
      const finished = session
      if (finished) bridge.cancel()
      return finished
    },
    install: () => bridge.install(),
  }
}

export function loadSparkleUpdater(resources: string) {
  const file = join(resources, '..', 'Frameworks', 'yogurt-sparkle.node')
  if (!existsSync(file)) return
  try { return createSparkleUpdater(createRequire(import.meta.url)(file) as Bridge) }
  catch (error) { console.warn('Could not load the macOS updater', error) }
}
