/** Reading aid only. Never feed this text to the editor, indexing, or a replacement transcript. */
export function withoutFillers(text: string): string {
  if (!/[呃嗯额]/u.test(text)) return text
  // Keep acknowledgments, questions, quoted speech, and words such as 金额 or 额度.
  const result = text.replace(/(^|[，,、。！？；;\s])([嗯呃额]{1,6})[，,、…\s]+(?=[\p{L}\p{N}])/gu,
    (match, boundary: string, sound: string, index: number) => {
      const after = text.slice(index + match.length)
      if (sound.includes('嗯') && /^(?:对|是|好|行|可以|没错|没问题|知道|明白|收到|同意|理解|了解|确认|不|嗯|OK\b|yes\b|no\b)/iu.test(after)) return match
      if (sound.includes('额') && /[金余限总份差数名配超定全巨高低]$/u.test(text.slice(0, index))) return match
      return boundary
    })
    // ASR also writes hesitation sounds inside clauses without any separators.
    .replace(/(^|[\p{Script=Han}，,、。\s])呃{1,4}(?:[，,、…]\s*)?(?=[\p{Script=Han}])/gu, (match, before: string, index: number, source: string) =>
      before === '打' || source[index + match.length] === '逆' ? match : before)
  return /[\p{L}\p{N}]/u.test(result) ? result : text
}
