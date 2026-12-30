import type { Filters } from './filters'

/**
 * What a question across meetings wants, by simple rules (swappable for something smarter later):
 * - find: where or what someone said: the best chunks of transcript;
 * - across: something gathered over many meetings (to-dos, decisions, a recap): each matching meeting's notes,
 *   which already sum it up;
 * - overview: how a meeting went, or what to make of it: a judgement of the whole meeting, so its notes and its best
 *   moments, not loose pieces (retrieve treats it as find when nothing narrows the meetings).
 */
export type Kind = 'find' | 'across' | 'overview'

const GATHER = /\b(?:action items?|to-?dos?|tasks|next steps|follow[- ]?ups?|decisions?|takeaways?)\b/i
const ALL = /\b(?:all|every|each|across|any)\b/i
const MINE = /\b(?:my|our)\s+(?:open\s+)?(?:action items?|to-?dos?|tasks|next steps|follow[- ]?ups?)\b/i
const DECIDED = /\bwhat\s+(?:did|have|has)\s+(?:we|they|i|the team)\s+(?:decide|decided|agree|agreed)\b/i
const RECAP = /\b(?:summari[sz]e|sum up|recap|overview|catch me up|what happened)\b/i
// "what was standup about?": a meeting's subject, which its notes sum up. One or two words before "about", and not
// someone's feelings or words ("what was Tarun worried about?"), so those and longer ones stay a find.
const FEELING = 'worried|concerned|upset|unsure|sure|excited|nervous|happy|unhappy|mad|angry|curious|confused|talking|talked|saying|said|asking|asked|complaining|thinking|joking|arguing|mentioning|mentioned'
const ABOUT = new RegExp(`\\bwhat\\s+(?:was|were)\\s+(?:the\\s+|my\\s+|our\\s+|today'?s\\s+|this\\s+|that\\s+)?(?:\\p{L}[\\p{L}\\p{N}'-]*\\s+)?(?!(?:${FEELING})\\s)\\p{L}[\\p{L}\\p{N}'-]*\\s+about\\b`, 'iu')
const WENT = /\bhow\s+(?:did|do|does)\b.*\b(?:go|went)\b|\bhow\s+(?:was|were)\b|\bwhat\s+(?:did|do)\s+\p{L}+\s+(?:think|make)\s+of\b|\b(?:vibe|impression|gist)s?\b/iu

export function questionKind(question: string, f: Filters): Kind {
  const dated = f.from !== undefined
  const tasks = /待[办辦]|行动项|行動項|后续任务|後續任務|决策|決策|决定事项|決定事項/u
  const recap = /总结|總結|汇总|彙總|回顾|回顧|会议纪要|會議紀要|概览|概覽|主要[讲講][了的]/u
  if (tasks.test(question) && (dated || /所有|全部|各场|各場|我(?:们|們)?的/u.test(question))) return 'across'
  if (recap.test(question)) return dated || /所有|各场|各場|全部|最近几|最近幾/u.test(question) ? 'across' : 'overview'
  if (MINE.test(question) || DECIDED.test(question)) return 'across'
  if (GATHER.test(question) && (ALL.test(question) || dated)) return 'across'
  if ((RECAP.test(question) || WENT.test(question) || ABOUT.test(question)) && (dated || /\bmeetings\b/i.test(question))) return 'across'
  if (RECAP.test(question) || WENT.test(question) || ABOUT.test(question)) return 'overview'
  return 'find'
}
