import type { ExternalModel } from './preferences'
import { ProviderError } from './preferences'

export async function providerJson(model: ExternalModel, path: string, payload: unknown, signal?: AbortSignal, headers?: Record<string, string>, fetcher = fetch): Promise<unknown> {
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
    throw new ProviderError(response.status === 401 || response.status === 403 ? 'authentication' : response.status === 400 || response.status === 404 ? 'unsupported' : 'unreachable')
  }
  try { return await response.json() } catch { throw new ProviderError('unsupported') }
}
