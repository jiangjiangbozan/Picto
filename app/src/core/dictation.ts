// 听写核心纯函数（PRD 8.1）：
// - 三种模式：word（单词读音）/ context（完整例句）/ word-context-word（词-句-词三连播）；
// - 普通模式允许重播，严格模式每段音频仅允许播放一次；
// - 答案归一化只处理首尾空格、多余空格与大小写（按模式配置）；
// - 判分只接受词条明确列出的词形（英美拼写变体仅在词条列出时接受），
//   单复数、时态、数字、连字符一律不做全局宽松转换；
// - 听写结果单独统计，不自动等同于 SRS 评分。
import type { Entry } from '@/models/word-pack'

export type DictationMode = 'word' | 'context' | 'word-context-word'
export type DictationPolicy = 'relaxed' | 'strict'

export const DICTATION_MODES: DictationMode[] = ['word', 'context', 'word-context-word']

/** 各模式播放文案：word 只读词，context 读完整例句，word-context-word 三连播。 */
export function buildPlaybackTexts(entry: Entry, mode: DictationMode): string[] {
  if (mode === 'word') return [entry.lemma]
  if (mode === 'context') return [entry.example ?? entry.lemma]
  return [entry.lemma, entry.example ?? entry.lemma, entry.lemma]
}

/** 答案归一化：首尾去空格、内部多余空格折叠为单个、大小写按模式配置。 */
export function normalizeAnswer(raw: string, caseSensitive: boolean): string {
  const collapsed = raw.replace(/\s+/g, ' ').trim()
  return caseSensitive ? collapsed : collapsed.toLowerCase()
}

/** 判分：归一化后与词条明确列出的词形精确匹配（lemma + variants），不做词形还原。 */
export function isAnswerCorrect(raw: string, entry: Entry, caseSensitive: boolean): boolean {
  const answer = normalizeAnswer(raw, caseSensitive)
  const accepted = [entry.lemma, ...entry.variants]
  return accepted.some((spelling) => normalizeAnswer(spelling, caseSensitive) === answer)
}

/** 听写一轮的抽词：Fisher-Yates 洗牌后取前 count 个，count 超过词池时取全部。 */
export function sampleEntries(entries: Entry[], count: number): Entry[] {
  const pool = [...entries]
  for (let index = pool.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1))
    // 循环不变量：index 与 swapIndex 均在 [0, pool.length) 内，非空断言安全。
    const current = pool[index]!
    pool[index] = pool[swapIndex]!
    pool[swapIndex] = current
  }
  return pool.slice(0, Math.max(0, count))
}
