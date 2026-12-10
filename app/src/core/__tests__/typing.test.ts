// 打字练习核心纯函数测试：前缀匹配、大小写不敏感判定、速度/准确率口径、
// 滚动窗口实时速度、常错字符统计与建议、平均值。
import { describe, expect, it } from 'vitest'
import {
  advanceRival,
  clampCursor,
  computeAverage,
  computeRacerProgress,
  computeRollingWpm,
  computeTypingStats,
  countFilled,
  countMatchedPrefix,
  createTypingBuffer,
  deleteAt,
  errorSuggestion,
  estimateCatchUpSeconds,
  insertCharAt,
  isBufferCorrect,
  isCharMatch,
  isWordCorrect,
  moveCursor,
  racerCoach,
  racerComment,
  round1,
  topErrorChars,
} from '@/core/typing'
import type { CoachContext } from '@/core/typing'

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

describe('打字光标缓冲区', () => {
  it('创建与目标等长的空缓冲区，光标在首位', () => {
    expect(createTypingBuffer(3)).toEqual({ typed: [null, null, null], cursor: 0 })
  })

  it('clampCursor 收敛越界、小数与 NaN', () => {
    expect(clampCursor(-5, 3)).toBe(0)
    expect(clampCursor(9, 3)).toBe(3)
    expect(clampCursor(1.8, 3)).toBe(1)
    expect(clampCursor(Number.NaN, 3)).toBe(0)
  })

  it('moveCursor 左右移动但不修改内容，边界处停住', () => {
    const buffer = createTypingBuffer(3)
    expect(moveCursor(buffer, 2)).toBe(2)
    expect(moveCursor(buffer, -1)).toBe(0)
    expect(moveCursor({ ...buffer, cursor: 2 }, 5)).toBe(3)
    expect(buffer.typed).toEqual([null, null, null])
  })

  it('insertCharAt 在光标处写入并右移，覆盖已有字符', () => {
    const buffer = { typed: ['a', null, 'c'], cursor: 1 }
    expect(insertCharAt(buffer, 'b')).toEqual({ typed: ['a', 'b', 'c'], cursor: 2 })
    expect(insertCharAt({ typed: ['a', 'b', 'c'], cursor: 3 }, 'd')).toEqual({
      typed: ['a', 'b', 'c'],
      cursor: 3,
    })
    expect(insertCharAt(buffer, 'xy')).toBe(buffer)
  })

  it('deleteAt：Backspace 删左侧并左移，Delete 删当前位置', () => {
    const buffer = { typed: ['a', 'b', 'c'], cursor: 2 }
    expect(deleteAt(buffer, true)).toEqual({ typed: ['a', null, 'c'], cursor: 1 })
    expect(deleteAt(buffer, false)).toEqual({ typed: ['a', 'b', null], cursor: 2 })
    expect(deleteAt({ typed: ['a', 'b'], cursor: 0 }, true)).toEqual({ typed: ['a', 'b'], cursor: 0 })
    expect(deleteAt({ typed: ['a', 'b'], cursor: 2 }, false)).toEqual({ typed: ['a', 'b'], cursor: 2 })
  })

  it('countFilled 只数已输入位置', () => {
    expect(countFilled({ typed: ['a', null, 'c'], cursor: 1 })).toBe(2)
    expect(countFilled(createTypingBuffer(3))).toBe(0)
  })

  it('isBufferCorrect 要求填满且逐字符一致，单词模式忽略大小写', () => {
    expect(isBufferCorrect({ typed: ['a', 'p', 'p', 'l', 'e'], cursor: 5 }, 'apple', true)).toBe(true)
    expect(isBufferCorrect({ typed: ['A', 'P', 'P', 'L', 'E'], cursor: 5 }, 'apple', true)).toBe(true)
    expect(isBufferCorrect({ typed: ['A', 'p', 'p', 'l', 'e'], cursor: 5 }, 'apple', false)).toBe(false)
    expect(isBufferCorrect({ typed: ['a', 'p', 'p', null, 'e'], cursor: 3 }, 'apple', true)).toBe(false)
    expect(isBufferCorrect({ typed: ['a', 'p', 'p', 'l', 'e'], cursor: 5 }, 'apples', true)).toBe(false)
  })
})

describe('竞速追赶', () => {
  it('对手按 tick 连续推进，单 tick 限时避免切后台后瞬间冲线', () => {
    const motion = advanceRival(0, 1000, 1000, 30, 30, 0)
    expect(motion.chars).toBeCloseTo(2.5, 5)
    expect(advanceRival(0, 1000, 60_000, 30, 30, 0).chars).toBeCloseTo(5, 5)
    expect(advanceRival(999, 1000, 60_000, 30, 30, 0).chars).toBe(1000)
  })

  it('玩家领先时对手加速追赶，落后时降速但仍有下限', () => {
    const even = advanceRival(0, 1000, 1000, 30, 30, 0).wpm
    const ahead = advanceRival(0, 1000, 1000, 30, 30, 10).wpm
    const behind = advanceRival(0, 1000, 1000, 30, 30, -10).wpm
    expect(ahead).toBeGreaterThan(even)
    expect(behind).toBeLessThan(even)
    expect(behind).toBeGreaterThanOrEqual(30 * 0.7)
    expect(ahead).toBeLessThanOrEqual(30 * 1.5)
  })

  it('配速参考玩家实时速度，快打字时对手也提速', () => {
    const slow = advanceRival(0, 1000, 1000, 30, 20, 0).wpm
    const fast = advanceRival(0, 1000, 1000, 30, 60, 0).wpm
    expect(fast).toBeGreaterThan(slow)
    expect(advanceRival(0, 1000, 1000, 30, 80, 0).trend).toBe('losing')
  })

  it('玩家停手时对手不跟着停，落后很多也只轻微放缓', () => {
    const idle = advanceRival(0, 1000, 1000, 30, 0, 15).wpm
    const farBehind = advanceRival(0, 1000, 1000, 30, 0, -40).wpm
    expect(idle).toBeGreaterThanOrEqual(30)
    expect(farBehind).toBeGreaterThanOrEqual(30 - 4.1)
  })

  it('玩家明显更快时对手上限跟着抬高，不会被 1.5 倍死限卡住', () => {
    const fastPlayer = advanceRival(0, 1000, 1000, 30, 90, 20).wpm
    expect(fastPlayer).toBeGreaterThan(30 * 1.5)
  })

  it('局面按差距区分领先、逼近、追赶、反超与终点', () => {
    const state = (chars: number) => computeRacerProgress(50, 100, { chars, wpm: 30, trend: 'steady' })
    expect(state(10).status).toBe('ahead')
    expect(state(46).status).toBe('closing')
    expect(state(52).status).toBe('chasing')
    expect(state(60).status).toBe('overtaken')
    expect(state(100).status).toBe('lost')
    expect(computeRacerProgress(100, 100, { chars: 40, wpm: 30, trend: 'losing' }).status).toBe('won')
    // 双方都在起点时不应误报“对手逼近”（0 差距不等于逼近）。
    expect(computeRacerProgress(0, 100, { chars: 0, wpm: 30, trend: 'steady' }).status).toBe('idle')
    expect(state(46).playerAhead).toBe(true)
    expect(state(52).gapPercent).toBe(-2)
  })

  it('评论明确表达逼近/反超且不制造焦虑', () => {
    const comment = (chars: number) => racerComment(computeRacerProgress(50, 100, { chars, wpm: 30, trend: 'gaining' }))
    expect(comment(46)).toContain('逼近')
    expect(comment(60)).toContain('反超')
    expect(comment(10)).toContain('领先')
    expect(comment(100)).toContain('照样会计入成绩')
  })
})

describe('追赶时长估算', () => {
  it('对手在后方且配速更快时给出正整数秒', () => {
    // 落后 30 个字符，速度差 12 WPM = 1 字符/秒 → 30 秒
    expect(estimateCatchUpSeconds(100, 70, 40, 52)).toBe(30)
  })

  it('对手已在前、同速或落后时返回 null（没有“追上”可言）', () => {
    expect(estimateCatchUpSeconds(70, 100, 40, 60)).toBeNull()
    expect(estimateCatchUpSeconds(100, 100, 40, 60)).toBeNull()
    expect(estimateCatchUpSeconds(100, 70, 40, 40)).toBeNull()
    expect(estimateCatchUpSeconds(100, 70, 40, 40.4)).toBeNull()
  })

  it('速度差极小时不返回无意义的大数', () => {
    expect(estimateCatchUpSeconds(3000, 100, 40, 40.2)).toBeNull()
  })

  it('最少 1 秒，不返回 0 或负值', () => {
    expect(estimateCatchUpSeconds(100, 99, 40, 60)).toBe(1)
  })
})

describe('配速员台词', () => {
  const line = (chars: number, context: Partial<CoachContext> = {}) =>
    racerCoach(computeRacerProgress(50, 100, { chars, wpm: 30, trend: 'gaining' }), {
      started: true,
      finished: false,
      won: false,
      idleSec: 0,
      seed: 0,
      ...context,
    })

  it('未开始时只提示如何开始，不带压力', () => {
    const start = line(0, { started: false })
    expect(start.tone).toBe('neutral')
    expect(start.text).toContain('第一个字')
  })

  it('长时间停手优先于局面判断，给出可执行的下一步', () => {
    const idle = line(10, { idleSec: 7 })
    expect(idle.tone).toBe('warn')
    expect(idle.text.length).toBeGreaterThan(0)
  })

  it('局面台词与语气一致：领先成功、被反超危险、对手先到中性', () => {
    expect(line(10).tone).toBe('success')
    expect(line(60).tone).toBe('danger')
    expect(line(100).tone).toBe('neutral')
  })

  it('结束时按胜负给不同台词，且都不归咎于用户', () => {
    const won = line(10, { finished: true, won: true })
    const lost = line(10, { finished: true, won: false })
    expect(won.tone).toBe('success')
    expect(lost.tone).toBe('neutral')
    expect(lost.text).not.toBe(won.text)
    expect(lost.text.length).toBeGreaterThan(0)
  })

  it('同一局面与同一换句种子返回同一句（不会每帧变脸）', () => {
    expect(line(10, { seed: 3 }).text).toBe(line(10, { seed: 3 }).text)
    expect(line(10, { seed: 0 }).text).not.toBe(line(10, { seed: 1 }).text)
  })
})
