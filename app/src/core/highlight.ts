// 正文生词高亮（纯函数）：把文章拆成「命中 / 未命中」片段，供机考阅读面板渲染 <mark>。
// 匹配口径（诚实）：与生词本同源的词集做精确匹配（小写），复数尝试去尾 s 一次——
// 不做 ed/ing 词形还原（与听写/生词本判分同一红线：不做词形还原冒充匹配）。
// 命中上限：超长文章最多标记前 200 处，防止大段正文渲染卡顿。
export interface HighlightSegment {
  text: string
  hit: boolean
}

export const HIGHLIGHT_LIMIT = 200

const WORD_PATTERN = /\b[A-Za-z][A-Za-z'-]*\b/g

function lookup(knownWords: Set<string>, raw: string): boolean {
  const lower = raw.toLowerCase()
  if (knownWords.has(lower)) return true
  if (lower.endsWith('s') && knownWords.has(lower.slice(0, -1))) return true
  return false
}

/** 拆分正文：词命中 knownWords 的片段 hit=true。knownWords 需已小写归一。 */
export function splitWithHighlights(text: string, knownWords: Set<string>): HighlightSegment[] {
  const segments: HighlightSegment[] = []
  let hits = 0
  let lastIndex = 0
  if (knownWords.size === 0) return text.length > 0 ? [{ text, hit: false }] : []
  WORD_PATTERN.lastIndex = 0
  for (const match of text.matchAll(WORD_PATTERN)) {
    const index = match.index ?? 0
    const word = match[0] ?? ''
    if (!lookup(knownWords, word)) continue
    if (hits >= HIGHLIGHT_LIMIT) continue
    if (index > lastIndex) segments.push({ text: text.slice(lastIndex, index), hit: false })
    segments.push({ text: word, hit: true })
    hits += 1
    lastIndex = index + word.length
  }
  if (lastIndex < text.length) segments.push({ text: text.slice(lastIndex), hit: false })
  return segments
}

/** 把生词本原文归一成词集：小写；短语拆成单词也加入（整句短语在正文里按词命中）。 */
export function collectNotebookWords(originalTexts: string[]): Set<string> {
  const words = new Set<string>()
  for (const text of originalTexts) {
    for (const match of text.toLowerCase().matchAll(WORD_PATTERN)) {
      const word = match[0]
      if (word) words.add(word)
    }
  }
  return words
}
