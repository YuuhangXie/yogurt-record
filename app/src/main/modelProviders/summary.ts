import type { Llm } from '../notes/enhance'
import { providerJson } from './http'
import { ProviderError, type ExternalModel } from './preferences'

export function externalSummary(model: ExternalModel, signal?: AbortSignal, fetcher = fetch): Llm {
  return {
    // Providers behind OpenAI-compatible endpoints do not share a tokenizer or a context limit.
    contextSize: 8192,
    count: async texts => texts.map(text => Math.ceil(text.replace(/[\x00-\x7f]+/g, part => 'x'.repeat(Math.ceil(part.length / 3))).length * 1.2)),
    chat: async (prompt, onToken, options) => {
      const messages = [...(options?.before ?? []).map((content, i) => ({ role: i % 2 === 0 ? 'user' : 'assistant', content })), { role: 'user', content: prompt }]
      const body = { model: model.model, messages, ...(options?.maxTokens ? { max_tokens: options.maxTokens } : {}), ...(options?.temperature === undefined ? {} : { temperature: options.temperature }) }
      const response = await providerJson(model, '/chat/completions', body, signal, undefined, fetcher) as { choices?: Array<{ message?: { content?: string } }> }
      const text = response?.choices?.[0]?.message?.content
      if (typeof text !== 'string' || !text.trim()) throw new ProviderError('unsupported')
      signal?.throwIfAborted()
      onToken(text)
      return text
    },
  }
}
