import type { Llm } from '../notes/enhance'
import { providerJson, requestProvider, responseEvents } from './http'
import { ProviderError, type ExternalModel } from './preferences'

type ChatCompletion = {
  error?: unknown
  choices?: Array<{ finish_reason?: string; delta?: ChatMessage; message?: ChatMessage }>
  usage?: { completion_tokens?: number; completion_tokens_details?: { reasoning_tokens?: number } }
}

type ChatMessage = { content?: unknown; reasoning_content?: unknown; reasoning?: unknown }

// A compatible endpoint can put <think> in content, split across arbitrary SSE frames.
// Retain only a possible tag prefix, never the reasoning text.
function visibleText(emit: (s: string) => void, thinking: () => void) {
  let pending = '', hidden = false
  return (piece: string, end = false) => {
    pending += piece
    while (pending) {
      const tag = hidden ? '</think>' : '<think>'
      const at = pending.toLowerCase().indexOf(tag)
      if (at >= 0) {
        if (!hidden && at) emit(pending.slice(0, at))
        hidden = !hidden
        if (hidden) thinking()
        pending = pending.slice(at + tag.length)
        continue
      }
      let rest = end ? 0 : Math.min(tag.length - 1, pending.length)
      while (rest && !tag.startsWith(pending.slice(-rest).toLowerCase())) rest--
      if (!hidden && pending.length > rest) emit(pending.slice(0, pending.length - rest))
      pending = pending.slice(pending.length - rest)
      break
    }
  }
}

async function readChat(response: Response, signal: AbortSignal | undefined, emit: (s: string) => void, onThinking: () => void) {
  let text = '', reasoned = false, finished = false, finish: string | undefined
  let usage: ChatCompletion['usage']
  const thinking = () => { if (!reasoned && !text.trim()) onThinking(); reasoned = true }
  const visible = visibleText(piece => { text += piece; emit(piece) }, thinking)
  for await (const event of responseEvents(response, signal, () => { finished = true })) {
    signal?.throwIfAborted()
    const chunk = event as ChatCompletion
    if (chunk?.error) throw new ProviderError('unreachable')
    if (chunk?.usage) usage = chunk.usage
    const choice = chunk?.choices?.[0]
    if (!choice) continue
    // Some gateways ignore stream=true and return a regular completion.
    if (choice.message && !choice.delta && !text) return { response: chunk, streamed: false }
    const delta = choice.delta
    if (delta?.reasoning_content || delta?.reasoning) thinking()
    if (typeof delta?.content === 'string') visible(delta.content)
    if (choice.finish_reason) finish = choice.finish_reason
  }
  if (!finish && !finished) throw new ProviderError('unreachable')
  if (finish && !['stop', 'length'].includes(finish)) throw new ProviderError('unsupported')
  visible('', true)
  return { response: { choices: [{ finish_reason: finish, message: { content: text, reasoning_content: reasoned } }], usage } as ChatCompletion, streamed: true }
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
  let streamSupported = true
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
        const payload = { ...body, ...(limit && { max_tokens: limit }) }
        let streamed = false, response: ChatCompletion
        const state = options?.onStreamState
        if (state && streamSupported) {
          const result = await requestProvider(model, '/chat/completions', { ...payload, stream: true }, signal, { Accept: 'text/event-stream' }, fetcher, timeout)
          signal?.throwIfAborted()
          // Only retry an explicit request rejection, never a broken stream or an authentication failure.
          if ([400, 406, 415, 422].includes(result.status)) {
            await result.body?.cancel().catch(() => {})
            streamSupported = false
            continue
          }
          const chat = await readChat(result, signal, onToken, () => state('thinking'))
          response = chat.response
          streamed = chat.streamed
        } else {
          response = await providerJson(model, '/chat/completions', payload, signal, undefined, fetcher, timeout) as ChatCompletion
        }
        signal?.throwIfAborted()
        const choice = response?.choices?.[0]
        const message = choice?.message
        if (!message) throw new ProviderError('unsupported')
        let text = ''
        let inlineThinking = false
        if (typeof message.content === 'string') {
          if (streamed) text = message.content
          else visibleText(piece => { text += piece }, () => { inlineThinking = true })(message.content, true)
        }
        const reasoned = !!thinking || retried || inlineThinking || !!message.reasoning || !!message.reasoning_content || (response.usage?.completion_tokens_details?.reasoning_tokens ?? 0) > 0
        const empty = !text.trim()
        const truncated = choice.finish_reason === 'length' || (!choice.finish_reason && empty && limit && (response.usage?.completion_tokens ?? 0) >= limit)
        // Discard even a partially written answer before retrying. Never stream,
        // log, persist or send reasoning_content back as an assistant message.
        if (truncated && streamed) state?.('reset')
        if (truncated && reasoned) {
          const ceiling = thinking ? 32_768 : 16_384
          if (retried || !limit || limit >= ceiling) throw new ProviderError('output-limit')
          limit = Math.min(ceiling, Math.max(8192, limit * 2))
          retried = true
          continue
        }
        if (truncated) throw new ProviderError('output-limit')
        if (empty) throw new ProviderError('empty-response')
        if (!streamed) onToken(text)
        return text
      }
    },
  }
}
