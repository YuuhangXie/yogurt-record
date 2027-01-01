import type { ExternalModel } from './preferences'
import { ProviderError } from './preferences'

export async function requestProvider(model: ExternalModel, path: string, payload: unknown, signal?: AbortSignal, headers?: Record<string, string>, fetcher = fetch, timeoutMs = 90_000) {
  const timeout = AbortSignal.timeout(timeoutMs)
  try {
    return await fetcher(model.endpoint.endsWith(path) ? model.endpoint : `${model.endpoint}${path}`, {
      method: 'POST', redirect: 'error', signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      headers: { 'Content-Type': 'application/json', ...(model.apiKey ? { Authorization: `Bearer ${model.apiKey}` } : {}), ...headers },
      body: JSON.stringify(payload),
    })
  } catch {
    signal?.throwIfAborted()
    throw new ProviderError('unreachable')
  }
}

async function requireProviderSuccess(response: Response) {
  if (!response.ok) {
    if (!response.bodyUsed) await response.body?.cancel().catch(() => {})
    throw new ProviderError(response.status === 401 || response.status === 403 ? 'authentication' : [400, 404, 413, 422].includes(response.status) ? 'unsupported' : 'unreachable', response.status)
  }
}

export async function providerJson(model: ExternalModel, path: string, payload: unknown, signal?: AbortSignal, headers?: Record<string, string>, fetcher = fetch, timeoutMs?: number): Promise<unknown> {
  const response = await requestProvider(model, path, payload, signal, headers, fetcher, timeoutMs)
  await requireProviderSuccess(response)
  try { return await response.json() } catch (e) {
    signal?.throwIfAborted()
    throw new ProviderError(e instanceof SyntaxError ? 'unsupported' : 'unreachable')
  }
}

export function isDashScopeNoWords(payload: unknown) {
  const error = payload as { code?: unknown; message?: unknown } | null | undefined
  return error?.code === 'ASR_RESPONSE_HAVE_NO_WORDS'
    || (error?.code === 'CLIENT_ERROR' && error.message === 'ASR_RESPONSE_HAVE_NO_WORDS')
}

/** DashScope may return JSON even when SSE is requested. Do not buffer a stream into a single JSON body. */
export async function* providerEvents(model: ExternalModel, path: string, payload: unknown, signal?: AbortSignal, fetcher = fetch): AsyncGenerator<unknown> {
  const response = await requestProvider(model, path, payload, signal, { 'X-DashScope-SSE': 'enable' }, fetcher)
  if (response.status === 400) {
    const error: unknown = await response.json().catch(() => undefined)
    signal?.throwIfAborted()
    if (isDashScopeNoWords(error)) { yield error; return }
  }
  yield* responseEvents(response, signal)
}

/** Share the UTF-8/SSE framing, without sending DashScope headers to chat endpoints. */
export async function* responseEvents(response: Response, signal?: AbortSignal, onDone?: () => void): AsyncGenerator<unknown> {
  await requireProviderSuccess(response)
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
      signal?.throwIfAborted()
      buffer += done ? decoder.decode() : decoder.decode(value, { stream: true })
      const events = buffer.split(/\r?\n\r?\n/)
      buffer = events.pop() ?? ''
      if (done && buffer.trim()) events.push(buffer)
      for (const event of events) {
        const data = event.split(/\r?\n/).filter(line => line.startsWith('data:')).map(line => line.slice(5).trim()).join('\n')
        if (data === '[DONE]') { onDone?.(); return }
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
