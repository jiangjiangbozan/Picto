// 听写答案归一化与判分测试（PRD 8.1 / 10.3）：
// 只处理首尾空格、多余空格与大小写；只接受词条明确列出的词形，
// 单复数、时态、数字、连字符不做全局宽松转换。
import { describe, expect, it } from 'vitest'
import { buildPlaybackTexts, isAnswerCorrect, normalizeAnswer } from '@/core/dictation'
import type { Entry } from '@/models/word-pack'

function makeEntry(overrides: Partial<Entry> = {}): Entry {
  return {
    id: 'es-001',
    packId: 'environment-60',
    lemma: 'ecosystem',
    variants: [],
    pos: 'n.',
    meaningZh: '生态系统',
    example: 'Coral reefs are among the most productive ecosystems on Earth.',
    groupId: 'g01',
    source: 'ai',
    qualityStatus: 'unreviewed',
    ...overrides,
  }
}

describe('答案归一化 normalizeAnswer', () => {
  it('去掉首尾空格', () => {
    expect(normalizeAnswer('  ecosystem  ', false)).toBe('ecosystem')
  })

  it('内部多余空格折叠为单个空格', () => {
    expect(normalizeAnswer('eco   system', false)).toBe('eco system')
  })

  it('大小写不敏感模式统一转小写', () => {
    expect(normalizeAnswer('EcoSystem', false)).toBe('ecosystem')
  })

  it('大小写敏感模式保留原样', () => {
    expect(normalizeAnswer('EcoSystem', true)).toBe('EcoSystem')
  })
})

describe('判分 isAnswerCorrect', () => {
  it('精确拼写判对', () => {
    expect(isAnswerCorrect('ecosystem', makeEntry(), false)).toBe(true)
  })

  it('首尾空格与大小写不敏感', () => {
    expect(isAnswerCorrect('  Ecosystem ', makeEntry(), false)).toBe(true)
  })

  it('大小写敏感时大写不判对', () => {
    expect(isAnswerCorrect('Ecosystem', makeEntry(), true)).toBe(false)
  })

  it('词条明确列出的拼写变体可接受', () => {
    const entry = makeEntry({ lemma: 'color', variants: ['colour'] })
    expect(isAnswerCorrect('colour', entry, false)).toBe(true)
  })

  it('复数形式不做全局宽松转换', () => {
    expect(isAnswerCorrect('ecosystems', makeEntry(), false)).toBe(false)
  })

  it('时态变化不做全局宽松转换', () => {
    expect(isAnswerCorrect('ecosystemed', makeEntry(), false)).toBe(false)
  })

  it('连字符与数字不做全局宽松转换', () => {
    const entry = makeEntry({ lemma: 'well-being' })
    expect(isAnswerCorrect('wellbeing', entry, false)).toBe(false)
    expect(isAnswerCorrect('1', entry, false)).toBe(false)
  })
})

describe('播放文案 buildPlaybackTexts', () => {
  it('单词模式只读词', () => {
    expect(buildPlaybackTexts(makeEntry(), 'word')).toEqual(['ecosystem'])
  })

  it('语境模式读完整例句', () => {
    expect(buildPlaybackTexts(makeEntry(), 'context')).toEqual([
      'Coral reefs are among the most productive ecosystems on Earth.',
    ])
  })

  it('词-句-词模式三连播', () => {
    expect(buildPlaybackTexts(makeEntry(), 'word-context-word')).toEqual([
      'ecosystem',
      'Coral reefs are among the most productive ecosystems on Earth.',
      'ecosystem',
    ])
  })
})
