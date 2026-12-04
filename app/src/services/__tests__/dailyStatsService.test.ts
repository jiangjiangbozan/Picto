// 每日统计聚合测试（PRD 4.7）：会话按归属日汇总，完整日/轻量日/休息日分类正确，
// 连续学习在 idle 中断、休息日桥接。fake-indexeddb 提供真实 IndexedDB 运行时。
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { dateToDayNumber, dayNumberToDate, todayInBusinessZone } from '@/core/dayStats'
import { database } from '@/db/database'
import { dailyStatsService } from '@/services/dailyStatsService'
import { settingsService } from '@/services/settingsService'
import { startOfToday } from '@/utils/datetime'

const NOW = 1_700_000_000_000

beforeEach(async () => {
  await database.delete()
  await database.open()
})

afterEach(async () => {
  await database.delete()
})

function makeSession(
  id: string,
  startedAt: number,
  endedAt: number,
  mode: 'review' | 'light',
  queueLength: number,
  graded: number,
) {
  return {
    id,
    startedAt,
    endedAt,
    mode,
    queueEntryIds: Array.from({ length: queueLength }, (_, index) => `${id}-e-${index}`),
    cursor: graded,
    gradeCounts: { again: 0, good: graded, easy: 0 },
    interrupted: false,
  }
}

describe('每日统计聚合', () => {
  it('完整日 / 轻量日 / 未完成日的分类与连续天数计算正确', async () => {
    const dayStart = startOfToday(NOW)
    const today = todayInBusinessZone(NOW)
    await database.sessions.bulkAdd([
      makeSession('s-today', dayStart, dayStart + 3_600_000, 'review', 10, 8),
      makeSession('s-yesterday', dayStart - 86_400_000, dayStart - 86_400_000 + 600_000, 'light', 5, 5),
      makeSession('s-d2', dayStart - 2 * 86_400_000, dayStart - 2 * 86_400_000 + 300_000, 'review', 5, 2),
    ])

    const startDay = dateToDayNumber(today) - 3
    const classifications = await dailyStatsService.getClassifications(
      dayNumberToDate(startDay),
      today,
    )
    expect(classifications.get(today)).toBe('complete')
    expect(classifications.get(dayNumberToDate(startDay + 2))).toBe('light')
    expect(classifications.get(dayNumberToDate(startDay + 1))).toBe('idle')

    // 今天完整 + 昨天轻量，前天 idle 中断 → 连续 2 天。
    const streak = await dailyStatsService.getStreak(NOW)
    expect(streak).toBe(2)
  })

  it('计划休息日桥接：不计入也不中断连续学习', async () => {
    const dayStart = startOfToday(NOW)
    const today = todayInBusinessZone(NOW)
    const yesterdayDay = dateToDayNumber(today) - 1
    const d3Day = yesterdayDay - 2
    await database.sessions.bulkAdd([
      makeSession('s-today', dayStart, dayStart + 3_600_000, 'review', 10, 10),
      makeSession('s-d3', dayStart - 3 * 86_400_000, dayStart - 3 * 86_400_000 + 3_600_000, 'review', 10, 10),
    ])
    // 昨天与 d2 均设为计划休息日。
    await settingsService.setRestDays([dayNumberToDate(yesterdayDay), dayNumberToDate(d3Day + 1)])

    const streak = await dailyStatsService.getStreak(NOW)
    expect(streak).toBe(2)
  })

  it('日历网格包含今天且未来日期为 null', async () => {
    const dayStart = startOfToday(NOW)
    const today = todayInBusinessZone(NOW)
    await database.sessions.bulkAdd([
      makeSession('s-today', dayStart, dayStart + 3_600_000, 'review', 10, 10),
    ])

    const grid = await dailyStatsService.getCalendarGrid(NOW)
    expect(grid.length).toBe(12)
    const flat = grid.flat()
    const todayCell = flat.find((cell) => cell?.date === today)
    expect(todayCell?.classification).toBe('complete')
    const futureCells = flat.filter((cell) => cell === null)
    expect(futureCells.length).toBeGreaterThan(0)
  })

  it('未结束会话按开始日归属，且轻量时长未满足 5 分钟不记轻量日', async () => {
    const dayStart = startOfToday(NOW)
    const today = todayInBusinessZone(NOW)
    // 未结束会话：无 endedAt，按 startedAt 归属今天；轻量卡数不足且时长不足 → idle。
    await database.sessions.add({
      id: 's-open',
      startedAt: dayStart,
      mode: 'light',
      queueEntryIds: ['a', 'b', 'c'],
      cursor: 2,
      gradeCounts: { again: 0, good: 2, easy: 0 },
      interrupted: false,
    })

    const classifications = await dailyStatsService.getClassifications(today, today)
    expect(classifications.get(today)).toBe('idle')
  })

  it('累计学习天数按会话归属日去重', async () => {
    const dayStart = startOfToday(NOW)
    await database.sessions.bulkAdd([
      makeSession('s-a', dayStart, dayStart + 3_600_000, 'review', 10, 8),
      makeSession('s-b', dayStart + 3_600_000, dayStart + 3_600_000 + 600_000, 'light', 5, 5),
      makeSession('s-c', dayStart - 2 * 86_400_000, dayStart - 2 * 86_400_000 + 300_000, 'review', 5, 2),
    ])
    expect(await dailyStatsService.getTotalStudyDays()).toBe(2)
  })
})
