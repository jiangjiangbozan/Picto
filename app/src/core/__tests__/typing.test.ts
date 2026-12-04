// 打字练习核心纯函数测试：前缀匹配、大小写不敏感判定、速度/准确率口径、
// 滚动窗口实时速度、常错字符统计与建议、平均值。
import { describe, expect, it } from 'vitest'
import {
  computeAverage,
  computeRollingWpm,
  computeTypingStats,
  countMatchedPrefix,
  errorSuggestion,
  isCharMatch,
  isWordCorrect,
  round1,
  topErrorChars,
} from '@/core/typing'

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
  it('gross WPM = 全部敲击字符 ÷ 5 ÷ 分钟，准确率 = 正确 ÷ 已敲', () => {
    // 30 秒敲对 50 个字符 → 50/5/0.5 = 20 WPM
    const stats = computeTypingStats(50, 50, 30_000)
    expect(stats.wpm).toBe(20)
    expect(stats.accuracy).toBe(1)
  })

  it('错误字符也计入速度分母（gross），准确率下降', () => {
    // 1 分钟敲 50 字符其中 40 个正确 → WPM 10、准确率 0.8
    const stats = computeTypingStats(40, 50, 60_000)
    expect(stats.wpm).toBe(10)
    expect(stats.accuracy).toBe(0.8)
  })

  it('未开始（0 分钟）时 WPM 为 0，准确率仍按字符数计算', () => {
    const stats = computeTypingStats(0, 0, 0)
    expect(stats.wpm).toBe(0)
    expect(stats.accuracy).toBe(0)
  })
})

describe('computeRollingWpm', () => {
  it('无敲击返回 0', () => {
    expect(computeRollingWpm([], 10_000)).toBe(0)
  })

  it('开始不足一个窗口：按实际已过时长（最少 1 秒）估算，抑制首秒尖峰', () => {
    // 4 秒敲 5 个字符（窗口 5s 未满）→ 5/5/(4/60) = 15 WPM
    const times = [0, 1000, 2000, 3000, 4000]
    expect(computeRollingWpm(times, 4000, 5000)).toBe(15)
  })

  it('首秒以内用 1 秒兜底，不会除零或爆表', () => {
    // 0.5 秒敲 2 个字符 → 2/5/(1/60) = 24 WPM（而非按 0.5 秒算出 48）
    expect(computeRollingWpm([0, 500], 500, 5000)).toBe(24)
  })

  it('只统计窗口内的字符；停顿超过窗口后回落到 0', () => {
    // 0..10 秒每秒一字符；now=10s，窗口 5s → 统计 t>=5s 的 6 个字符 → 6/5/(5/60)=14.4
    const times = Array.from({ length: 11 }, (_, i) => i * 1000)
    expect(computeRollingWpm(times, 10_000, 5000)).toBe(14.4)
    // 停顿到 30 秒：窗口内没有字符 → 0
    expect(computeRollingWpm(times, 30_000, 5000)).toBe(0)
  })
})

describe('topErrorChars', () => {
  it('按次数降序取前 N，同次数按字符排序', () => {
    const counts = { e: 3, ' ': 5, a: 3 }
    expect(topErrorChars(counts, 2)).toEqual([
      { char: ' ', count: 5 },
      { char: 'a', count: 3 },
    ])
  })

  it('undefined 与空计数返回空列表', () => {
    expect(topErrorChars(undefined)).toEqual([])
    expect(topErrorChars({}, 3)).toEqual([])
  })
})

describe('errorSuggestion', () => {
  it('按字符类型给建议：空格/标点/大写/字母', () => {
    expect(errorSuggestion(' ')).toContain('空格')
    expect(errorSuggestion('.')).toContain('标点')
    expect(errorSuggestion('E')).toContain('大写')
    expect(errorSuggestion('e')).toContain('字母')
  })
})

describe('round1', () => {
  it('消除浮点尾数', () => {
    expect(round1(30 - 24.7)).toBe(5.3)
    expect(round1(0.1 + 0.2)).toBe(0.3)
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
