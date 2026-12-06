// 词包搜索（词包浏览页）：纯函数，不碰 DOM 与存储。
// 词包是构建期内嵌的静态数据（3.5k 条量级，见 packs/environment-60/index.ts 的内存查询决策），
// 因此搜索在内存完成，不下推数据库；排序按「匹配强度」而不是出现顺序，
// 让精确命中的单词排在「释义里恰好含这个词」的结果前面。
import type { Entry } from '@/models/word-pack'

/** 参与搜索的条目：词条本身 + 冗余的词群标题（词群标题也作为可搜索文本）。 */
export interface SearchableEntry {
  entry: Entry
  groupTitle: string
}

/** 命中字段，用于结果说明与后续扩展（当前 UI 直接高亮文本，不单独展示）。 */
export type MatchField = 'lemma' | 'variants' | 'meaningZh' | 'pos' | 'group'

export interface WordSearchHit {
  entry: Entry
  groupTitle: string
  matchField: MatchField
  /** 匹配强度，仅用于排序，不对外承诺具体数值。 */
  score: number
}

/** 匹配强度分层，数值只保证「单词 > 变体 > 释义 > 词性 > 词群」这一相对顺序。 */
interface ScoreTier {
  exact: number
  prefix: number
  contains: number
}

const LEMMA_TIER: ScoreTier = { exact: 1000, prefix: 800, contains: 600 }
const VARIANT_TIER: ScoreTier = { exact: 500, prefix: 420, contains: 360 }
const MEANING_TIER: ScoreTier = { exact: 300, prefix: 260, contains: 200 }
const POS_TIER: ScoreTier = { exact: 150, prefix: 130, contains: 100 }
const GROUP_TIER: ScoreTier = { exact: 80, prefix: 65, contains: 50 }

/** 归一化查询串：去首尾空白 + 转小写（中文不受影响），空串表示未搜索。 */
export function normalizeQuery(rawQuery: string): string {
  return rawQuery.trim().toLowerCase()
}

/** 按分层给单段文本打分：完全相等 > 前缀 > 包含 > 不匹配（0）。 */
function scoreText(text: string, query: string, tier: ScoreTier): number {
  if (text === '') return 0
  const normalized = text.toLowerCase()
  if (normalized === query) return tier.exact
  if (normalized.startsWith(query)) return tier.prefix
  if (normalized.includes(query)) return tier.contains
  return 0
}

/** 单条打分：取所有字段里的最高分，并记录命中的字段。 */
function scoreEntry(
  entry: Entry,
  groupTitle: string,
  query: string,
): { score: number; matchField: MatchField } | null {
  let bestScore = 0
  let bestField: MatchField | null = null

  const lemmaScore = scoreText(entry.lemma, query, LEMMA_TIER)
  if (lemmaScore > bestScore) {
    bestScore = lemmaScore
    bestField = 'lemma'
  }
  for (const variant of entry.variants) {
    const variantScore = scoreText(variant, query, VARIANT_TIER)
    if (variantScore > bestScore) {
      bestScore = variantScore
      bestField = 'variants'
    }
  }
  const meaningScore = scoreText(entry.meaningZh, query, MEANING_TIER)
  if (meaningScore > bestScore) {
    bestScore = meaningScore
    bestField = 'meaningZh'
  }
  const posScore = scoreText(entry.pos, query, POS_TIER)
  if (posScore > bestScore) {
    bestScore = posScore
    bestField = 'pos'
  }
  const groupScore = scoreText(groupTitle, query, GROUP_TIER)
  if (groupScore > bestScore) {
    bestScore = groupScore
    bestField = 'group'
  }

  return bestField === null ? null : { score: bestScore, matchField: bestField }
}

/**
 * 搜索词条，返回按相关度降序的结果。
 * 同分时保持词包原顺序（词群顺序 → 组内顺序），保证结果稳定、可预期。
 */
export function searchEntries(items: readonly SearchableEntry[], rawQuery: string): WordSearchHit[] {
  const query = normalizeQuery(rawQuery)
  if (query === '') return []

  const ranked: Array<WordSearchHit & { order: number }> = []
  items.forEach((item, order) => {
    const match = scoreEntry(item.entry, item.groupTitle, query)
    if (match === null) return
    ranked.push({ entry: item.entry, groupTitle: item.groupTitle, ...match, order })
  })

  ranked.sort((left, right) => right.score - left.score || left.order - right.order)
  return ranked.map((item) => ({
    entry: item.entry,
    groupTitle: item.groupTitle,
    matchField: item.matchField,
    score: item.score,
  }))
}

/** 高亮片段：hit 为 true 的片段是查询命中的原文。 */
export interface HighlightSegment {
  text: string
  hit: boolean
}

/**
 * 把文本按查询串切成交错片段，供模板逐段渲染（不用 v-html，避免注入）。
 * 大小写不敏感、命中全部出现位置；查询为空或未命中时返回整段原文。
 */
export function highlightSegments(text: string, rawQuery: string): HighlightSegment[] {
  const query = normalizeQuery(rawQuery)
  if (query === '' || text === '') return [{ text, hit: false }]

  const haystack = text.toLowerCase()
  const segments: HighlightSegment[] = []
  let cursor = 0
  let found = haystack.indexOf(query)

  while (found !== -1) {
    if (found > cursor) segments.push({ text: text.slice(cursor, found), hit: false })
    segments.push({ text: text.slice(found, found + query.length), hit: true })
    cursor = found + query.length
    found = haystack.indexOf(query, cursor)
  }

  if (cursor < text.length) segments.push({ text: text.slice(cursor), hit: false })
  return segments.length === 0 ? [{ text, hit: false }] : segments
}
