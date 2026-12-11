// 复现题生成（纯函数）：从本地词库检索“形似词 / 近义词”构造可信干扰项。
// 设计取舍：
// - 词形题用编辑距离 + 公共前缀 + 长度差，优先同词书、同词性，保证选项看起来真的像；
// - 词义题用中文释义的二元词片段 + 共享关键词，并用同章节/同词性补足；
// - 本地不足时只用同书同词性词补位，不静默编造释义，也不在核心流程里依赖未授权的网络接口。
// 需要联网补充时由上层显式提供候选，不把网络请求藏进纯函数。
import type { Entry } from '@/models/word-pack'
import type { ReinforcementStage } from '@/core/studyCycle'
import { MAX_CHOICE_COUNT, MIN_CHOICE_COUNT } from '@/core/studyCycle'

export type ChoiceStage = Exclude<ReinforcementStage, 'spelling'>

export interface StudyChoiceQuestion {
  stage: ChoiceStage
  /** 题面：词形题显示中文释义，词义题显示英文词形。 */
  prompt: string
  /** 题面辅助信息（词性/音标），不参与判分。 */
  promptHint?: string
  /** 已乱序的选项；词形题是英文单词，词义题是中文释义。 */
  options: string[]
  answerIndex: number
  /** 正确选项原文，判分失败时用于展示。 */
  answer: string
}

const CJK_STOPWORDS = new Set([
  '的',
  '地',
  '得',
  '了',
  '着',
  '过',
  '和',
  '与',
  '及',
  '或',
  '等',
  '是',
  '使',
  '让',
  '把',
  '被',
  '在',
  '有',
  '无',
  '不',
  '很',
  '更',
  '最',
  '某人',
  '某物',
  '某事',
  '一个',
  '一种',
  '表示',
  '进行',
  '变得',
  '状态',
  '动作',
])

function clampChoiceCount(value: number): number {
  return Math.min(MAX_CHOICE_COUNT, Math.max(MIN_CHOICE_COUNT, Math.round(value)))
}

function normalized(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ')
}

/** 小型可复现随机源：种子固定时题目选项顺序可测试，避免用 Math.random 让断言不稳定。 */
function createRng(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function shuffle<T>(items: T[], rng: () => number): T[] {
  const result = [...items]
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(rng() * (index + 1))
    const current = result[index]
    const other = result[swap]
    if (current !== undefined && other !== undefined) {
      result[index] = other
      result[swap] = current
    }
  }
  return result
}

/** 标准 Levenshtein 距离；词长很短，逐词计算足够快。 */
function editDistance(left: string, right: string): number {
  const previous = Array.from({ length: right.length + 1 }, (_, index) => index)
  for (let leftIndex = 1; leftIndex <= left.length; leftIndex += 1) {
    const current = [leftIndex]
    for (let rightIndex = 1; rightIndex <= right.length; rightIndex += 1) {
      const cost = left[leftIndex - 1] === right[rightIndex - 1] ? 0 : 1
      current[rightIndex] = Math.min(
        (current[rightIndex - 1] ?? 0) + 1,
        (previous[rightIndex] ?? 0) + 1,
        (previous[rightIndex - 1] ?? 0) + cost,
      )
    }
    for (let index = 0; index < current.length; index += 1) previous[index] = current[index] ?? 0
  }
  return previous[right.length] ?? Math.max(left.length, right.length)
}

function commonPrefixLength(left: string, right: string): number {
  const limit = Math.min(left.length, right.length)
  let index = 0
  while (index < limit && left[index] === right[index]) index += 1
  return index
}

/** 词形相似度 0–1：编辑距离占主导，公共前缀/同首字母/长度接近是辅助信号。 */
export function formSimilarity(left: string, right: string): number {
  const a = normalized(left)
  const b = normalized(right)
  if (!a || !b || a === b) return a === b ? 1 : 0
  const maxLength = Math.max(a.length, b.length)
  const editScore = 1 - editDistance(a, b) / maxLength
  const prefixScore = commonPrefixLength(a, b) / Math.min(a.length, b.length)
  const lengthScore = 1 - Math.abs(a.length - b.length) / maxLength
  const firstLetterScore = a[0] === b[0] ? 0.12 : 0
  return Math.max(0, Math.min(1, editScore * 0.55 + prefixScore * 0.23 + lengthScore * 0.1 + firstLetterScore))
}

/** 中文释义切成有意义的片段；不依赖分词库，避免引入额外大依赖。 */
function meaningFragments(text: string): Set<string> {
  const fragments = new Set<string>()
  const tokens = text
    .toLowerCase()
    .split(/[^\p{Script=Han}a-z0-9]+/u)
    .map((token) => token.trim())
    .filter((token) => token.length > 0 && !CJK_STOPWORDS.has(token))
  for (const token of tokens) {
    if (token.length <= 6) fragments.add(token)
    for (let index = 0; index < token.length - 1; index += 1) {
      const fragment = token.slice(index, index + 2)
      if (!CJK_STOPWORDS.has(fragment)) fragments.add(fragment)
    }
  }
  return fragments
}

/** 词义相似度 0–1：共享片段占比为主，同词性/同章节只作为排序加权。 */
export function meaningSimilarity(left: string, right: string): number {
  const a = meaningFragments(left)
  const b = meaningFragments(right)
  if (a.size === 0 || b.size === 0) return 0
  let intersection = 0
  for (const fragment of a) if (b.has(fragment)) intersection += 1
  const union = a.size + b.size - intersection
  return union > 0 ? intersection / union : 0
}

interface RankedCandidate {
  entry: Entry
  score: number
}

function candidateScore(target: Entry, candidate: Entry, stage: ChoiceStage): number {
  const samePos = target.pos !== '' && target.pos === candidate.pos ? 0.08 : 0
  const sameGroup = target.groupId !== '' && target.groupId === candidate.groupId ? 0.12 : 0
  // 同一本词书的词优先：选项尽量来自学习者正在学的书，避免把另一本文的词混进题面。
  const sameBook = target.packId === candidate.packId ? 0.1 : 0
  const textScore =
    stage === 'form'
      ? formSimilarity(target.lemma, candidate.lemma)
      : meaningSimilarity(target.meaningZh, candidate.meaningZh)
  return textScore + samePos + sameGroup + sameBook
}

function rankCandidates(target: Entry, entries: Entry[], stage: ChoiceStage): RankedCandidate[] {
  const targetLemma = normalized(target.lemma)
  const targetMeaning = normalized(target.meaningZh)
  const seenOptions = new Set<string>()
  const ranked: RankedCandidate[] = []
  for (const entry of entries) {
    if (entry.id === target.id) continue
    if (stage === 'form') {
      const lemma = normalized(entry.lemma)
      if (!lemma || lemma === targetLemma || seenOptions.has(lemma)) continue
      seenOptions.add(lemma)
    } else {
      const meaning = normalized(entry.meaningZh)
      if (!meaning || meaning === targetMeaning || seenOptions.has(meaning)) continue
      seenOptions.add(meaning)
    }
    ranked.push({ entry, score: candidateScore(target, entry, stage) })
  }
  return ranked.sort((left, right) => right.score - left.score)
}

function optionOf(entry: Entry, stage: ChoiceStage): string {
  return stage === 'form' ? entry.lemma : entry.meaningZh
}

function collectDistractors(
  target: Entry,
  entries: Entry[],
  stage: ChoiceStage,
  count: number,
): string[] {
  const ranked = rankCandidates(target, entries, stage)
  const targetOption = normalized(optionOf(target, stage))
  const selected: string[] = []
  const seen = new Set<string>([targetOption])

  const take = (candidate: Entry): void => {
    const option = optionOf(candidate, stage)
    const key = normalized(option)
    if (!key || seen.has(key) || selected.length >= count) return
    seen.add(key)
    selected.push(option)
  }

  for (const candidate of ranked) take(candidate.entry)
  if (selected.length >= count) return selected

  // 本地相似项不足时，优先用同词书、同词性词补位；不伪造释义，也不把目标词自己塞回去。
  const sameBook = entries.filter((entry) => entry.packId === target.packId)
  const sameBookAndPos = sameBook.filter((entry) => entry.pos === target.pos)
  for (const candidate of [...sameBookAndPos, ...sameBook]) take(candidate)
  if (selected.length >= count) return selected

  for (const candidate of entries) take(candidate)
  return selected
}

/**
 * 生成一道词形/词义四选一题。
 * - 目标词必须有所需文本（词形题需要释义，词义题需要释义）；
 * - 选项去重后不足 minCount 时返回 null，由学习流程跳过该复现，不拿重复项凑数；
 * - seed 固定时选项顺序与答案下标可复现。
 */
export function buildChoiceQuestion(
  stage: ChoiceStage,
  target: Entry,
  entries: Entry[],
  choiceCount = 4,
  seed = Date.now(),
): StudyChoiceQuestion | null {
  const count = clampChoiceCount(choiceCount)
  if (!target.lemma.trim() || !target.meaningZh.trim()) return null
  const correct = stage === 'form' ? target.lemma : target.meaningZh
  const distractors = collectDistractors(target, entries, stage, count - 1)
  if (distractors.length < count - 1) return null

  const rng = createRng(seed)
  const options = shuffle([correct, ...distractors], rng)
  const answerIndex = options.findIndex((option) => normalized(option) === normalized(correct))
  if (answerIndex < 0) return null
  return {
    stage,
    prompt: stage === 'form' ? target.meaningZh : target.lemma,
    promptHint: stage === 'form' ? target.pos : target.phonetic?.uk ?? target.phonetic?.us,
    options,
    answerIndex,
    answer: correct,
  }
}
