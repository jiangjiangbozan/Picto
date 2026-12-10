// 跨周趋势单测：升序排序、缺失口径（新学按 0、均分断线）。
import { describe, expect, it } from 'vitest'
import { buildWeeklyTrend } from '../weeklyTrend'
import type { WeeklySnapshot } from '@/models/weekly-snapshot'

function snapshot(weekStart: string, overrides: Partial<WeeklySnapshot> = {}): WeeklySnapshot {
  return {
    weekStart,
    text: '',
    newLearned: 0,
    reviewCount: 0,
    examAverage: null,
    typingWpm: null,
    streak: 0,
    createdAt: 0,
    ...overrides,
  }
}

describe('buildWeeklyTrend', () => {
  it('按 weekStart 升序输出点序（输入乱序）', () => {
    const trend = buildWeeklyTrend([
      snapshot('2026-12-07', { newLearned: 10 }),
      snapshot('2026-11-30', { newLearned: 5 }),
      snapshot('2026-12-14', { newLearned: 20 }),
    ])
    expect(trend.newLearned.map((point) => point.weekStart)).toEqual(['2026-11-30', '2026-12-07', '2026-12-14'])
    expect(trend.newLearned.map((point) => point.value)).toEqual([5, 10, 20])
  })

  it('新学/复习缺失按 0 处理；均分与 WPM 缺失保留 null（断线）', () => {
    const trend = buildWeeklyTrend([snapshot('2026-12-07')])
    expect(trend.newLearned[0]?.value).toBe(0)
    expect(trend.reviewCount[0]?.value).toBe(0)
    expect(trend.examAverage[0]?.value).toBeNull()
    expect(trend.typingWpm[0]?.value).toBeNull()
  })

  it('有值的均分/WPM 正常进入点序', () => {
    const trend = buildWeeklyTrend([
      snapshot('2026-12-07', { examAverage: 6.5, typingWpm: 40 }),
      snapshot('2026-12-14', { examAverage: 7, typingWpm: 45 }),
    ])
    expect(trend.examAverage.map((point) => point.value)).toEqual([6.5, 7])
    expect(trend.typingWpm.map((point) => point.value)).toEqual([40, 45])
  })
})
