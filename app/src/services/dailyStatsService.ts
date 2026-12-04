// 每日统计服务：从 sessions 聚合每日学习记录，结合休息日设置产出日分类、
// 连续学习天数与日历热力图数据。聚合规则（PRD 4.7）：
// 已结束会话按 endedAt 归属日期，未结束会话按 startedAt 归属；
// 计划量 = 会话队列快照长度，完成量 = 会话累计评分次数。
import { database } from '@/db/database'
import type { StudySession } from '@/models/learning'
import {
  buildCalendarGrid,
  classifyDay,
  computeStreak,
  dateToDayNumber,
  dayNumberToDate,
  DEFAULT_CALENDAR_WEEKS,
  todayInBusinessZone,
  type DayClassification,
  type DayInput,
  type StreakDay,
} from '@/core/dayStats'
import { settingsService } from '@/services/settingsService'

export const dailyStatsService = {
  async getRestDays(): Promise<Set<string>> {
    return settingsService.getRestDays()
  },

  /** 指定日期范围的每日学习记录（含当天的未结束会话）。 */
  async collectDayInputs(startDate: string, endDate: string): Promise<Map<string, DayInput>> {
    const startDay = dateToDayNumber(startDate)
    const endDay = dateToDayNumber(endDate)
    const sessions = await database.sessions.toArray()
    const records = new Map<string, DayInput>()
    for (const session of sessions) {
      const dayNumber = dateToDayNumber(toSessionDate(session))
      if (dayNumber < startDay || dayNumber > endDay) continue
      const date = dayNumberToDate(dayNumber)
      const record = records.get(date) ?? emptyDayInput()
      const graded = session.gradeCounts.again + session.gradeCounts.good + session.gradeCounts.easy
      if (session.mode === 'light') {
        // 轻量会话只参与轻量日判定，不混入“完成计划 80%”的常规计划量。
        record.hasLightSession = true
        record.lightGraded += graded
        record.lightDurationMs += (session.endedAt ?? session.startedAt) - session.startedAt
      } else {
        record.queued += session.queueEntryIds.length
        record.graded += graded
      }
      records.set(date, record)
    }
    return records
  },

  /** 日分类（含休息日），用于日历热力图与统计。 */
  async getClassifications(startDate: string, endDate: string): Promise<Map<string, DayClassification>> {
    const [records, restDays] = await Promise.all([
      this.collectDayInputs(startDate, endDate),
      this.getRestDays(),
    ])
    const result = new Map<string, DayClassification>()
    const startDay = dateToDayNumber(startDate)
    const endDay = dateToDayNumber(endDate)
    for (let day = startDay; day <= endDay; day += 1) {
      const date = dayNumberToDate(day)
      result.set(date, classifyDay(records.get(date) ?? emptyDayInput(), restDays.has(date)))
    }
    return result
  },

  /** 连续学习天数（计划休息日桥接，不中断也不计入）。 */
  async getStreak(now: number): Promise<number> {
    const today = todayInBusinessZone(now)
    const startDay = dateToDayNumber(today) - DEFAULT_CALENDAR_WEEKS * 7
    const startDate = dayNumberToDate(startDay)
    const classifications = await this.getClassifications(startDate, today)
    const days: StreakDay[] = [...classifications.entries()].map(([date, classification]) => ({
      date,
      classification,
    }))
    return computeStreak(today, days)
  },

  /** 累计学习天数：全部会话归属日（业务时区）去重计数。 */
  async getTotalStudyDays(): Promise<number> {
    const sessions = await database.sessions.toArray()
    return new Set(sessions.map((session) => toSessionDate(session))).size
  },

  /** 最近 12 周日历网格（列=周，行=周一至周日，未来日期为 null）。 */
  async getCalendarGrid(now: number): Promise<ReturnType<typeof buildCalendarGrid>> {
    const today = todayInBusinessZone(now)
    const startDay = dateToDayNumber(today) - DEFAULT_CALENDAR_WEEKS * 7
    const startDate = dayNumberToDate(startDay)
    const classifications = await this.getClassifications(startDate, today)
    return buildCalendarGrid(today, DEFAULT_CALENDAR_WEEKS, classifications)
  },
}

function emptyDayInput(): DayInput {
  return { queued: 0, graded: 0, hasLightSession: false, lightGraded: 0, lightDurationMs: 0 }
}

/** 会话归属日期：已结束按 endedAt，未结束按 startedAt（业务时区）。 */
function toSessionDate(session: StudySession): string {
  return todayInBusinessZone(session.endedAt ?? session.startedAt)
}
