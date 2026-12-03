import type { ExternalModel } from './preferences'
import { ProviderError } from './preferences'

async function requestProvider(model: ExternalModel, path: string, payload: unknown, signal?: AbortSignal, headers?: Record<string, string>, fetcher = fetch) {
  let response: Response
  const timeout = AbortSignal.timeout(90_000)
  try {
    response = await fetcher(model.endpoint.endsWith(path) ? model.endpoint : `${model.endpoint}${path}`, {
      method: 'POST', redirect: 'error', signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      headers: { 'Content-Type': 'application/json', ...(model.apiKey ? { Authorization: `Bearer ${model.apiKey}` } : {}), ...headers },
      body: JSON.stringify(payload),
    })
  } catch {
    signal?.throwIfAborted()
    throw new ProviderError('unreachable')
  }
  if (!response.ok) {
    await response.body?.cancel().catch(() => {})
    throw new ProviderError(response.status === 401 || response.status === 403 ? 'authentication' : [400, 404, 413, 422].includes(response.status) ? 'unsupported' : 'unreachable', response.status)
  }
  return response
}

export async function providerJson(model: ExternalModel, path: string, payload: unknown, signal?: AbortSignal, headers?: Record<string, string>, fetcher = fetch): Promise<unknown> {
  const response = await requestProvider(model, path, payload, signal, headers, fetcher)
  try { return await response.json() } catch { signal?.throwIfAborted(); throw new ProviderError('unsupported') }
}

/** DashScope may return JSON even when SSE is requested. Do not buffer a stream into a single JSON body. */
export async function* providerEvents(model: ExternalModel, path: string, payload: unknown, signal?: AbortSignal, fetcher = fetch): AsyncGenerator<unknown> {
  const response = await requestProvider(model, path, payload, signal, { 'X-DashScope-SSE': 'enable' }, fetcher)
  if (!response.headers.get('content-type')?.toLowerCase().includes('text/event-stream')) {
    try { yield await response.json() } catch { signal?.throwIfAborted(); throw new ProviderError('unsupported') }
    return
  }
  if (!response.body) throw new ProviderError('unsupported')
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  try {
    for (;;) {
      const { value, done } = await reader.read()
      buffer += done ? decoder.decode() : decoder.decode(value, { stream: true })
      const events = buffer.split(/\r?\n\r?\n/)
      buffer = events.pop() ?? ''
      if (done && buffer.trim()) events.push(buffer)
      for (const event of events) {
        const data = event.split(/\r?\n/).filter(line => line.startsWith('data:')).map(line => line.slice(5).trim()).join('\n')
        if (data === '[DONE]') return
        if (data) {
          let payload: unknown
          try { payload = JSON.parse(data) } catch { throw new ProviderError('unsupported') }
          yield payload
        }
      }
      if (done) break
    }
  } catch (error) {
    signal?.throwIfAborted()
    throw error instanceof ProviderError ? error : new ProviderError('unreachable')
  } finally {
    await reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}
