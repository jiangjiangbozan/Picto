// 日分类、连续天数、日历网格与 7 日负载投影的纯函数测试（PRD 4.7 / 6.4）。
import { describe, expect, it } from 'vitest'
import {
  buildCalendarGrid,
  classifyDay,
  computeStreak,
  projectNextWeekLoad,
  todayInBusinessZone,
  type DayInput,
} from '@/core/dayStats'
import { startOfToday } from '@/utils/datetime'

const NOW = 1_700_000_000_000

function makeDay(overrides: Partial<DayInput> = {}): DayInput {
  return {
    queued: 10,
    graded: 10,
    hasLightSession: false,
    lightGraded: 0,
    lightDurationMs: 0,
    ...overrides,
  }
}

describe('日分类 classifyDay', () => {
  it('完成计划 ≥80% 记为完整学习日', () => {
    expect(classifyDay(makeDay({ graded: 8 }), false)).toBe('complete')
  })

  it('完成不足 80% 不记完整学习日', () => {
    expect(classifyDay(makeDay({ graded: 7 }), false)).toBe('idle')
  })

  it('轻量模式完成 5 张卡记为轻量日', () => {
    const day = makeDay({ queued: 0, graded: 0, hasLightSession: true, lightGraded: 5 })
    expect(classifyDay(day, false)).toBe('light')
  })

  it('轻量模式有效学习 ≥5 分钟记为轻量日', () => {
    const day = makeDay({
      queued: 0,
      graded: 0,
      hasLightSession: true,
      lightGraded: 3,
      lightDurationMs: 5 * 60 * 1000,
    })
    expect(classifyDay(day, false)).toBe('light')
  })

  it('常规计划完成 ≥80% 优先于轻量判定', () => {
    const day = makeDay({ queued: 10, graded: 8, hasLightSession: true, lightGraded: 2 })
    expect(classifyDay(day, false)).toBe('complete')
  })

  it('计划休息日优先于其他状态，且无需学习记录', () => {
    expect(classifyDay(makeDay({ queued: 0, graded: 0 }), true)).toBe('rest')
  })

  it('未学习且非休息日记为 idle', () => {
    expect(classifyDay(makeDay({ queued: 0, graded: 0 }), false)).toBe('idle')
  })
})

describe('连续学习天数 computeStreak', () => {
  const T = '2026-12-02'
  const Y = '2026-12-01'
  const D2 = '2026-11-30'
  const D3 = '2026-11-29'

  it('今天已学：从今天连续计数', () => {
    const days = [
      { date: T, classification: 'complete' },
      { date: Y, classification: 'complete' },
      { date: D2, classification: 'light' },
    ] as const
    expect(computeStreak(T, [...days])).toBe(3)
  })

  it('今天还没学：不算中断，从昨天起算', () => {
    const days = [{ date: Y, classification: 'complete' }, { date: D2, classification: 'light' }] as const
    expect(computeStreak(T, [...days])).toBe(2)
  })

  it('计划休息日桥接：不计入也不中断', () => {
    const days = [
      { date: T, classification: 'complete' },
      { date: Y, classification: 'rest' },
      { date: D2, classification: 'complete' },
    ] as const
    expect(computeStreak(T, [...days])).toBe(2)
  })

  it('idle 中断连续统计', () => {
    const days = [
      { date: T, classification: 'complete' },
      { date: Y, classification: 'idle' },
      { date: D2, classification: 'complete' },
      { date: D3, classification: 'complete' },
    ] as const
    expect(computeStreak(T, [...days])).toBe(1)
  })
})

describe('日历网格 buildCalendarGrid', () => {
  it('12 周 × 7 天，列首为周一，未来日期为 null', () => {
    // 2026-12-02 是周三（2026-12-02 实际为周三）。
    const grid = buildCalendarGrid('2026-12-02', 12, new Map())
    expect(grid.length).toBe(12)
    for (const column of grid) expect(column.length).toBe(7)
    // 最后一列是本周（周一到周日），周一=11-30，周三之后为 null。
    const lastColumn = grid[grid.length - 1]
    expect(lastColumn?.[0]?.date).toBe('2026-11-30')
    expect(lastColumn?.[3]).toBeNull()
    expect(lastColumn?.[6]).toBeNull()
  })
})

describe('7 日负载投影 projectNextWeekLoad', () => {
  it('确定到期按天分桶，新词估算落在第 1 天与第 4 天', () => {
    const dayStart = startOfToday(NOW)
    const dueCards = [
      { entryId: 'a', dueAt: dayStart + 86_400_000 + 1000 },
      { entryId: 'b', dueAt: dayStart + 86_400_000 + 2000 },
      { entryId: 'c', dueAt: dayStart + 2 * 86_400_000 + 500 },
    ]
    const items = projectNextWeekLoad(todayInBusinessZone(NOW), NOW, dueCards, 10)
    expect(items.length).toBe(7)
    expect(items[0]?.definiteDue).toBe(2)
    expect(items[0]?.estimatedNewReviews).toBe(10)
    expect(items[1]?.definiteDue).toBe(1)
    expect(items[1]?.estimatedNewReviews).toBe(0)
    expect(items[3]?.estimatedNewReviews).toBe(10)
    expect(items[6]?.estimatedNewReviews).toBe(0)
  })

  it('已过期（dueAt <= now）的卡不计入未来负载', () => {
    const dayStart = startOfToday(NOW)
    const dueCards = [
      { entryId: 'a', dueAt: NOW - 1000 },
      { entryId: 'b', dueAt: dayStart + 86_400_000 + 500 },
    ]
    const items = projectNextWeekLoad(todayInBusinessZone(NOW), NOW, dueCards, 0)
    expect(items[0]?.definiteDue).toBe(1)
  })
})
