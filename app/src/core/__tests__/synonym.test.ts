// 同义替换出题与判分单测：seed 可复现、选项乱序完整、判分归一化口径、重复检查。
import { describe, expect, it } from 'vitest'
import {
  addSynonymToIndex,
  buildSynonymIndex,
  buildSynonymQuestions,
  findSynonymDuplicate,
  findSynonymDuplicateInIndex,
  isSynonymAnswerCorrect,
  normalizeSynonymChoice,
} from '../synonym'
import type { SynonymGroup } from '@/models/synonym'

const groups: SynonymGroup[] = [
  {
    id: 'syn-0001',
    prompt: 'important',
    answer: 'crucial',
    distractors: ['optional', 'ordinary', 'casual'],
    meaningZh: '重要的',
    sentence: 'Regular practice is ___ for improving fluency.',
  },
  {
    id: 'syn-0002',
    prompt: 'increase',
    answer: 'rise',
    distractors: ['decline', 'shrink', 'halt'],
    meaningZh: '增加',
    sentence: 'House prices continued to ___ all decade.',
  },
  {
    id: 'syn-0003',
    prompt: 'solve',
    answer: 'address',
    distractors: ['ignore', 'delay', 'postpone'],
    meaningZh: '解决',
    sentence: 'The plan fails to ___ the root cause.',
  },
]

describe('normalizeSynonymChoice / isSynonymAnswerCorrect', () => {
  it('大小写、首尾空格与多余空格不判错', () => {
    expect(normalizeSynonymChoice('  Rise ')).toBe('rise')
    expect(isSynonymAnswerCorrect('RISE', 'rise')).toBe(true)
    expect(isSynonymAnswerCorrect('opt  for', 'opt for')).toBe(true)
    expect(isSynonymAnswerCorrect('opt for', 'opted for')).toBe(false)
  })
})

describe('findSynonymDuplicate', () => {
  it('目标表达与替换都相同返回 pair，优先于只同 prompt', () => {
    const match = findSynonymDuplicate({ prompt: '  IMPORTANT ', answer: 'Crucial' }, groups)
    expect(match?.kind).toBe('pair')
    expect(match?.group.id).toBe('syn-0001')
  })

  it('只同目标表达返回 prompt，供软提示而不是阻止保存', () => {
    const match = findSynonymDuplicate({ prompt: 'important', answer: 'vital' }, groups)
    expect(match?.kind).toBe('prompt')
    expect(match?.group.id).toBe('syn-0001')
  })

  it('没有同目标表达时返回 null', () => {
    expect(findSynonymDuplicate({ prompt: 'reduce', answer: 'cut' }, groups)).toBeNull()
  })
})

describe('SynonymIndex', () => {
  it('增量索引与逐组扫描结果一致，并优先返回 pair', () => {
    const index = buildSynonymIndex(groups)
    expect(findSynonymDuplicateInIndex({ prompt: ' IMPORTANT ', answer: 'crucial' }, index)?.kind).toBe('pair')
    const promptOnly = findSynonymDuplicateInIndex({ prompt: 'important', answer: 'vital' }, index)
    expect(promptOnly?.kind).toBe('prompt')
    expect(promptOnly?.group.id).toBe('syn-0001')
  })

  it('同 prompt 的不同 answer 都进入 pair 集合，prompt 仍指向第一个组', () => {
    const index = buildSynonymIndex(groups)
    addSynonymToIndex(index, {
      id: 'syn-0004',
      prompt: 'important',
      answer: 'vital',
      distractors: ['a', 'b', 'c'],
      meaningZh: '重要的',
      sentence: 'A ___ point.',
    })
    expect(findSynonymDuplicateInIndex({ prompt: 'important', answer: 'vital' }, index)?.kind).toBe('pair')
    expect(findSynonymDuplicateInIndex({ prompt: 'important', answer: 'not-there' }, index)?.kind).toBe('prompt')
  })
})

describe('buildSynonymQuestions', () => {
  it('seed 相同则抽题与选项顺序完全一致（错题重练可复现）', () => {
    const first = buildSynonymQuestions(groups, 3, 42)
    const second = buildSynonymQuestions(groups, 3, 42)
    expect(first).toEqual(second)
  })

  it('每题四个选项无重复，正确项必在选项中且索引正确', () => {
    for (const question of buildSynonymQuestions(groups, 3, 7)) {
      expect(question.options).toHaveLength(4)
      expect(new Set(question.options.map((option) => normalizeSynonymChoice(option))).size).toBe(4)
      const answer = question.options[question.answerIndex]
      expect(answer).toBeDefined()
      expect(isSynonymAnswerCorrect(answer ?? '', groups.find((group) => group.id === question.groupId)?.answer ?? '')).toBe(true)
    }
  })

  it('count 超过词包总量时按总量封顶；0 返回空数组', () => {
    expect(buildSynonymQuestions(groups, 99, 1)).toHaveLength(3)
    expect(buildSynonymQuestions(groups, 0, 1)).toHaveLength(0)
  })
})
