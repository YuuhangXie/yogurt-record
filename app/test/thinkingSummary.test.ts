import { expect, it, vi } from 'vitest'
import { externalSummary } from '../src/main/modelProviders/summary'
import { enhance } from '../src/main/notes/enhance'

const deepseek = { endpoint: 'https://api.deepseek.com/v1', model: 'deepseek-v4-pro' }
const gateway = { endpoint: 'https://gateway.example/v1', model: 'other-model' }
const answer = '## 会议概览\n- 周五发布。'
const completion = (content: string | null, finish = 'stop') => Response.json({
  choices: [{ finish_reason: finish, message: { content, reasoning_content: 'PRIVATE_REASONING' } }],
})
const request = (send: ReturnType<typeof vi.fn<typeof fetch>>, index = 0) => JSON.parse(String(send.mock.calls[index][1]?.body))

it.each([[24, 2048], [40, 2048], [400, 8192], [700, 8192], [2048, 16_384]])('keeps thinking on and reserves room for a %i-token answer', async (maxTokens, budget) => {
  const send = vi.fn<typeof fetch>().mockResolvedValueOnce(completion(answer))
  const result = await externalSummary(deepseek, undefined, send).chat('摘要', () => {}, { maxTokens, temperature: 0.3 })
  expect(result).toBe(answer)
  expect(request(send)).toEqual({ model: deepseek.model, messages: [{ role: 'user', content: '摘要' }], thinking: { type: 'enabled' }, max_tokens: budget })
})

it.each([null, '', '## An incomplete answer'])('retries only the truncated turn and never emits the partial result %j', async content => {
  const send = vi.fn<typeof fetch>().mockResolvedValueOnce(completion(content, 'length')).mockResolvedValueOnce(completion(answer))
  const output = vi.fn()
  const llm = externalSummary({ ...deepseek, endpoint: 'https://api.deepseek.com' }, undefined, send)
  await expect(llm.chat('补充待办事项', output, { maxTokens: 400, before: ['原问题', '已生成的正文'] })).resolves.toBe(answer)
  expect(send).toHaveBeenCalledTimes(2)
  expect(send.mock.calls.every(([url]) => url === 'https://api.deepseek.com/chat/completions')).toBe(true)
  expect(request(send, 1)).toEqual({ ...request(send), max_tokens: 16_384 })
  expect(request(send, 1).messages).toEqual([{ role: 'user', content: '原问题' }, { role: 'assistant', content: '已生成的正文' }, { role: 'user', content: '补充待办事项' }])
  expect(output.mock.calls).toEqual([[answer]])
})

it('keeps gateways on their original protocol and recognizes a spent reasoning budget from usage', async () => {
  const send = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json({
    choices: [{ message: { content: '' } }],
    usage: { completion_tokens: 2048, completion_tokens_details: { reasoning_tokens: 2048 } },
  })).mockResolvedValueOnce(completion(answer))
  const llm = externalSummary({ ...gateway, model: 'deepseek-v4-pro' }, undefined, send)
  await expect(llm.chat('会议纪要', () => {}, { maxTokens: 2048 })).resolves.toBe(answer)
  expect(request(send)).not.toHaveProperty('thinking')
  expect(request(send).max_tokens).toBe(2048)
  expect(request(send, 1)).toEqual({ ...request(send), max_tokens: 8192 })
})

it('keeps ordinary chat requests unchanged and never retries an authentication error', async () => {
  const send = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response(null, { status: 401 }))
  await expect(externalSummary(gateway, undefined, send).chat('test', () => {}, { maxTokens: 24, temperature: 0.3 })).rejects.toMatchObject({ reason: 'authentication' })
  expect(send).toHaveBeenCalledTimes(1)
  expect(request(send)).toEqual({ model: gateway.model, messages: [{ role: 'user', content: 'test' }], max_tokens: 24, temperature: 0.3 })
})

it('stops after one retry and does not pass incomplete text or reasoning to the UI', async () => {
  const send = vi.fn<typeof fetch>().mockResolvedValueOnce(completion('', 'length')).mockResolvedValueOnce(completion('partial', 'length'))
  const output = vi.fn()
  await expect(externalSummary(deepseek, undefined, send).chat('摘要', output, { maxTokens: 2048 })).rejects.toMatchObject({ reason: 'output-limit' })
  expect(send).toHaveBeenCalledTimes(2)
  expect(request(send, 1)).toEqual({ ...request(send), max_tokens: 32_768 })
  expect(output).not.toHaveBeenCalled()
})

it('distinguishes a successful but empty response from an unsupported model', async () => {
  const send = vi.fn<typeof fetch>().mockResolvedValueOnce(completion('  '))
  const output = vi.fn()
  await expect(externalSummary(deepseek, undefined, send).chat('摘要', output, { maxTokens: 2048 })).rejects.toMatchObject({ reason: 'empty-response' })
  expect(send).toHaveBeenCalledTimes(1)
  expect(output).not.toHaveBeenCalled()
})

it('never retries or emits tokens after the user stops generation', async () => {
  const stop = new AbortController(), output = vi.fn()
  const send = vi.fn<typeof fetch>().mockImplementationOnce(async () => { stop.abort(); return completion('', 'length') })
  await expect(externalSummary(deepseek, stop.signal, send).chat('摘要', output, { maxTokens: 2048 })).rejects.toMatchObject({ name: 'AbortError' })
  expect(send).toHaveBeenCalledTimes(1)
  expect(output).not.toHaveBeenCalled()
})

it('preserves a complete summary when only the optional next-steps request runs out of tokens', async () => {
  const send = vi.fn<typeof fetch>().mockResolvedValueOnce(completion(answer))
    .mockResolvedValueOnce(completion('', 'length')).mockResolvedValueOnce(completion('partial', 'length'))
  const output = vi.fn()
  const md = await enhance({ meeting: { title: '发布会', attendees: [] }, mine: '', segments: [], language: 'zh' }, externalSummary(deepseek, undefined, send), output)
  expect(send).toHaveBeenCalledTimes(3)
  expect(md).toBe(answer)
  expect(output.mock.calls).toEqual([[answer]])
})

it('retries only the affected part of a long meeting, then uses completed sections in the final prompt', async () => {
  const segments = Array.from({ length: 100 }, (_, id) => ({
    id, meetingId: 'm', track: 'them' as const, speaker: 'Speaker ' + (id % 2 + 1),
    text: '周五发布。'.repeat(16), startMs: id * 15_000, endMs: id * 15_000 + 14_000,
  }))
  const final = '## 会议概览\n- 发布计划\n## 会议纪要\n- 周五发布。\n## 待办事项\n- 更新文档。'
  const send = vi.fn<typeof fetch>().mockResolvedValueOnce(completion('第一段结论'))
    .mockResolvedValueOnce(completion('未完成的段落', 'length'))
    .mockResolvedValueOnce(completion('第二段结论')).mockResolvedValueOnce(completion(final))
  const output = vi.fn()
  const llm = externalSummary(deepseek, undefined, send)
  const input = { meeting: { title: '讨论记录', attendees: [] }, mine: '', segments, language: 'zh' }
  const direct = vi.fn<typeof fetch>().mockResolvedValueOnce(completion(final))
  await expect(enhance(input, externalSummary(deepseek, undefined, direct), () => {})).resolves.toBe(final)
  expect(direct).toHaveBeenCalledTimes(1)
  const md = await enhance(input, { ...llm, contextSize: 8192 }, output)
  expect(md).toBe(final)
  expect(send).toHaveBeenCalledTimes(4)
  expect(request(send, 2)).toEqual({ ...request(send, 1), max_tokens: 16_384 })
  const prompt = request(send, 3).messages[0].content
  expect(prompt).toContain('第一段结论')
  expect(prompt).toContain('第二段结论')
  expect(prompt).not.toMatch(/未完成的段落|PRIVATE_REASONING/)
  expect(output.mock.calls).toEqual([[final]])
})
