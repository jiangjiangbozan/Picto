// 同义替换出题与判分（纯函数）。
// 出题口径固定为测试：抽题（可复现 seed）+ 每题四个选项乱序（正确项位置随机）；
// 判分与听写/生词本同口径：小写 + trim + 空白折叠后精确比较，不做词形还原。
import type { SynonymGroup } from '@/models/synonym'

export interface SynonymQuestion {
  groupId: string
  /** 题面表达。 */
  prompt: string
  /** 正确替换的原文；判分记录快照用，不参与渲染。 */
  answer: string
  /** 目标表达中文释义；判分记录快照用。 */
  meaningZh: string
  /** 含 ___ 占位符的原创例句。 */
  sentence: string
  /** 四个选项，已乱序。 */
  options: string[]
  /** 正确选项下标。 */
  answerIndex: number
}

/** mulberry32：小型可复现伪随机源（只用于抽题与乱序，非安全用途）。 */
function createRng(seed: number): () => number {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function shuffle<T>(input: T[], rng: () => number): T[] {
  const items = [...input]
  for (let index = items.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(rng() * (index + 1))
    const a = items[index]
    const b = items[swap]
    if (a !== undefined && b !== undefined) {
      items[index] = b
      items[swap] = a
    }
  }
  return items
}

export function normalizeSynonymChoice(text: string): string {
  return text.trim().toLowerCase().replace(/\s+/g, ' ')
}

export function isSynonymAnswerCorrect(chosen: string, answer: string): boolean {
  return normalizeSynonymChoice(chosen) === normalizeSynonymChoice(answer)
}

export type SynonymDuplicateKind = 'prompt' | 'pair'

/** 与已有替换组重复：pair=目标表达和正确替换都相同；prompt=目标表达相同但替换不同。 */
export interface SynonymDuplicateMatch {
  group: SynonymGroup
  kind: SynonymDuplicateKind
}

/** 批量查重索引：prompt 只保留首个组，pair 用规范化后的组合键，避免逐行扫描已有组。 */
export interface SynonymIndex {
  prompts: Map<string, SynonymGroup>
  pairs: Set<string>
}

function pairKey(prompt: string, answer: string): string {
  return `${prompt}\u0000${answer}`
}

/** 把一组替换组建成索引；调用方可在批量处理中持续 `addSynonymToIndex`，保持 O(1) 查重。 */
export function buildSynonymIndex(groups: SynonymGroup[]): SynonymIndex {
  const index: SynonymIndex = { prompts: new Map(), pairs: new Set() }
  for (const group of groups) addSynonymToIndex(index, group)
  return index
}

/** 增量加入索引：同 prompt 的不同替换仍进入 pairs，但 prompts 保留第一个用于软提示。 */
export function addSynonymToIndex(index: SynonymIndex, group: SynonymGroup): void {
  const prompt = normalizeSynonymChoice(group.prompt)
  const answer = normalizeSynonymChoice(group.answer)
  if (!index.prompts.has(prompt)) index.prompts.set(prompt, group)
  index.pairs.add(pairKey(prompt, answer))
}

/** 在已建好的索引上查重；语义与 findSynonymDuplicate 一致，但用于批量/逐行场景避免重复扫描。 */
export function findSynonymDuplicateInIndex(
  input: Pick<SynonymGroup, 'prompt' | 'answer'>,
  index: SynonymIndex,
): SynonymDuplicateMatch | null {
  const prompt = normalizeSynonymChoice(input.prompt)
  const answer = normalizeSynonymChoice(input.answer)
  const first = index.prompts.get(prompt)
  if (!first) return null
  return { group: first, kind: index.pairs.has(pairKey(prompt, answer)) ? 'pair' : 'prompt' }
}

/**
 * 查找同义替换重复项（只做规范化后的精确比较，不做语义判断）。
 * 先匹配 prompt+answer，确保同义对能提示为更强的 pair 级重复；否则退回 prompt 级提示。
 */
export function findSynonymDuplicate(
  input: Pick<SynonymGroup, 'prompt' | 'answer'>,
  groups: SynonymGroup[],
): SynonymDuplicateMatch | null {
  return findSynonymDuplicateInIndex(input, buildSynonymIndex(groups))
}

/**
 * 从替换组出题：seed 固定时抽题与选项顺序均可复现（错题重练同一 seed 得同一卷）。
 * count 超过词包总量时按总量封顶。
 */
export function buildSynonymQuestions(groups: SynonymGroup[], count: number, seed: number): SynonymQuestion[] {
  const rng = createRng(seed)
  const picked = shuffle(groups, rng).slice(0, Math.max(0, Math.min(count, groups.length)))
  return picked.map((group) => {
    const options = shuffle([group.answer, ...group.distractors], rng)
    return {
      groupId: group.id,
      prompt: group.prompt,
      answer: group.answer,
      meaningZh: group.meaningZh,
      sentence: group.sentence,
      options,
      answerIndex: options.findIndex((option) => normalizeSynonymChoice(option) === normalizeSynonymChoice(group.answer)),
    }
  })
}
