import type { Llm } from '../notes/enhance'
import { providerJson } from './http'
import { ProviderError, type ExternalModel } from './preferences'

type ChatCompletion = {
  choices?: Array<{ finish_reason?: string; message?: { content?: unknown; reasoning_content?: unknown } }>
  usage?: { completion_tokens?: number; completion_tokens_details?: { reasoning_tokens?: number } }
}

// DeepSeek counts thinking and visible text against the same max_tokens.
// Only the official endpoint gets provider-specific options. Compatible gateways
// can still signal a spent reasoning budget in their first response.
function deepSeekMode(model: ExternalModel) {
  if (new URL(model.endpoint).hostname !== 'api.deepseek.com') return
  if (/^deepseek-(?:v4-(?:pro|flash)|flash)$/i.test(model.model)) return 'explicit'
  if (model.model === 'deepseek-reasoner') return 'implicit'
}

function thinkingLimit(requested: number) {
  if (requested <= 64) return 2048 // connection check and title
  if (requested <= 1024) return 8192 // section or next steps
  return Math.max(requested, 16_384)
}

// A non-streaming response can spend several minutes reasoning before the
// first byte of visible output. The caller's stop signal still wins immediately.
function thinkingTimeout(limit: number) {
  if (limit <= 2048) return 90_000
  if (limit <= 8192) return 210_000
  return limit <= 16_384 ? 360_000 : 660_000
}

export function externalSummary(model: ExternalModel, signal?: AbortSignal, fetcher = fetch): Llm {
  const thinking = deepSeekMode(model)
  return {
    // Let the official V4 endpoint read more of a meeting in one pass. The
    // planning window stays conservative for gateways with unknown limits.
    contextSize: thinking === 'explicit' ? 32_768 : 8192,
    count: async texts => texts.map(text => Math.ceil(text.replace(/[\x00-\x7f]+/g, part => 'x'.repeat(Math.ceil(part.length / 3))).length * 1.2)),
    chat: async (prompt, onToken, options) => {
      const messages = [...(options?.before ?? []).map((content, i) => ({ role: i % 2 === 0 ? 'user' : 'assistant', content })), { role: 'user', content: prompt }]
      const body = {
        model: model.model, messages,
        ...(thinking === 'explicit' && { thinking: { type: 'enabled' } }),
        ...(!thinking && options?.temperature !== undefined && { temperature: options.temperature }),
      }
      const requested = options?.maxTokens
      let limit = thinking && requested ? thinkingLimit(requested) : requested
      let retried = false
      for (;;) {
        signal?.throwIfAborted()
        const timeout = (thinking || retried) && limit ? thinkingTimeout(limit) : undefined
        const response = await providerJson(model, '/chat/completions', { ...body, ...(limit && { max_tokens: limit }) }, signal, undefined, fetcher, timeout) as ChatCompletion
        signal?.throwIfAborted()
        const choice = response?.choices?.[0]
        const message = choice?.message
        if (!message) throw new ProviderError('unsupported')
        const text = message.content
        const reasoned = !!thinking || retried || !!message.reasoning_content || (response.usage?.completion_tokens_details?.reasoning_tokens ?? 0) > 0
        const empty = typeof text !== 'string' || !text.trim()
        const truncated = choice.finish_reason === 'length' || (!choice.finish_reason && empty && limit && (response.usage?.completion_tokens ?? 0) >= limit)
        // Discard even a partially written answer before retrying. Never stream,
        // log, persist or send reasoning_content back as an assistant message.
        if (truncated && reasoned) {
          const ceiling = thinking ? 32_768 : 16_384
          if (retried || !limit || limit >= ceiling) throw new ProviderError('output-limit')
          limit = Math.min(ceiling, Math.max(8192, limit * 2))
          retried = true
          continue
        }
        if (empty) throw new ProviderError(truncated ? 'output-limit' : 'empty-response')
        onToken(text)
        return text
      }
    },
  }
}
