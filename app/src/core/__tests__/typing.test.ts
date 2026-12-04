// 打字练习核心纯函数测试：前缀匹配、大小写不敏感判定、速度/准确率口径与平均值。
import { describe, expect, it } from 'vitest'
import { computeAverage, computeTypingStats, countMatchedPrefix, isCharMatch, isWordCorrect } from '@/core/typing'

describe('countMatchedPrefix', () => {
  it('统计与目标串一致的连续前缀长度', () => {
    expect(countMatchedPrefix('', 'apple')).toBe(0)
    expect(countMatchedPrefix('ap', 'apple')).toBe(2)
    expect(countMatchedPrefix('appz', 'apple')).toBe(3)
  })

  it('输入超过目标长度时只比对目标长度', () => {
    expect(countMatchedPrefix('apples', 'apple')).toBe(5)
  })

  it('区分大小写（与目标逐字符相等才算匹配）', () => {
    expect(countMatchedPrefix('App', 'apple')).toBe(0)
  })
})

describe('isWordCorrect', () => {
  it('大小写不敏感地判定单词正确', () => {
    expect(isWordCorrect('Apple', 'apple')).toBe(true)
    expect(isWordCorrect('apple', 'apple')).toBe(true)
    expect(isWordCorrect('apples', 'apple')).toBe(false)
    expect(isWordCorrect('', 'apple')).toBe(false)
  })
})

describe('isCharMatch', () => {
  it('文章模式：严格逐字符比对（区分大小写，支持空格与标点）', () => {
    expect(isCharMatch('a', 'a', false)).toBe(true)
    expect(isCharMatch('A', 'a', false)).toBe(false)
    expect(isCharMatch(' ', ' ', false)).toBe(true)
    expect(isCharMatch(',', ',', false)).toBe(true)
    expect(isCharMatch('.', ',', false)).toBe(false)
  })

  it('单词模式：大小写不敏感', () => {
    expect(isCharMatch('A', 'a', true)).toBe(true)
    expect(isCharMatch('b', 'a', true)).toBe(false)
  })

  it('非单字符输入不匹配', () => {
    expect(isCharMatch('', 'a', false)).toBe(false)
    expect(isCharMatch('ab', 'a', false)).toBe(false)
  })
})

describe('computeTypingStats', () => {
  it('WPM = 正确字符 ÷ 5 ÷ 分钟，准确率 = 正确 ÷ 已敲', () => {
    // 30 秒敲对 50 个字符 → 50/5/0.5 = 20 WPM
    const stats = computeTypingStats(50, 50, 30_000)
    expect(stats.wpm).toBe(20)
    expect(stats.accuracy).toBe(1)
  })

  it('未开始（0 分钟）时 WPM 为 0，准确率仍按字符数计算', () => {
    const stats = computeTypingStats(0, 0, 0)
    expect(stats.wpm).toBe(0)
    expect(stats.accuracy).toBe(0)
  })

  it('输错字符计入分母，准确率下降', () => {
    const stats = computeTypingStats(40, 50, 60_000)
    expect(stats.accuracy).toBe(0.8)
  })
})

describe('computeAverage', () => {
  it('空列表返回 0', () => {
    expect(computeAverage([])).toEqual({ avgWpm: 0, avgAccuracy: 0 })
  })

  it('多轮平均并保留 1 位小数', () => {
    const result = computeAverage([
      { wpm: 10.2, accuracy: 0.9 },
      { wpm: 9.8, accuracy: 0.8 },
    ])
    expect(result.avgWpm).toBe(10)
    expect(result.avgAccuracy).toBe(0.9)
  })
})
