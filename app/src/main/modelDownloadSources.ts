import type { ModelDownloadSource } from '../shared/types'
import { normalizeUpdateMirror } from './updateReleases'

export function modelDownloadSources(source: string, preference: ModelDownloadSource = 'auto', endpoint = process.env.HF_ENDPOINT, projectMirror?: string): string[] {
  const url = new URL(source)
  if (preference === 'official' || url.search || url.hash || url.username || url.password) return [source]
  if (projectMirror && url.origin === 'https://github.com' && url.pathname.includes('/releases/download/')) {
    return [new URL(`models/github.com${url.pathname}`, normalizeUpdateMirror(projectMirror)).href, source]
  }
  if (url.origin !== 'https://huggingface.co' || !url.pathname.includes('/resolve/')) return [source]
  let custom: string | undefined
  if (endpoint) {
    try { custom = normalizeUpdateMirror(endpoint) }
    catch { /* Use the public mirror if the override is invalid. */ }
  }
  const alternate = (custom ?? 'https://hf-mirror.com/') + url.pathname.slice(1)
  return [...new Set(preference === 'mirror' || custom ? [alternate, source] : [source, alternate])]
}
