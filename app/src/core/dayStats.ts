// 打卡与学习统计纯函数（PRD 4.7 / 6.4）：
// - 完整学习日 = 完成当天已确认计划的至少 80%；
// - 轻量学习日 = 主动选择轻量模式且完成 5 张卡或至少 5 分钟有效学习；
// - 计划休息日 = 用户设定，不增加连续学习天数，也不中断连续学习统计；
// - 不提供补签；统计只记录真实发生的行为。
// 日期一律用业务时区的 'YYYY-MM-DD' 字符串表达，天数换算用 UTC 日编号，不依赖本地时区。
import { partsInZone, startOfToday } from '@/utils/datetime'

export type DayClassification = 'complete' | 'light' | 'rest' | 'idle'

export const COMPLETE_DAY_RATIO = 0.8
export const LIGHT_MIN_CARDS = 5
export const LIGHT_MIN_DURATION_MS = 5 * 60 * 1000
export const DEFAULT_CALENDAR_WEEKS = 12

export interface DayInput {
  /** 当天常规（非轻量）会话的队列总量（已确认计划）。 */
  queued: number
  /** 当天常规会话完成的评分次数。 */
  graded: number
  hasLightSession: boolean
  lightGraded: number
  lightDurationMs: number
}

export function classifyDay(day: DayInput, isRestDay: boolean): DayClassification {
  if (isRestDay) return 'rest'
  if (day.queued > 0 && day.graded >= Math.ceil(day.queued * COMPLETE_DAY_RATIO)) return 'complete'
  if (
    day.hasLightSession &&
    (day.lightGraded >= LIGHT_MIN_CARDS || day.lightDurationMs >= LIGHT_MIN_DURATION_MS)
  ) {
    return 'light'
  }
  return 'idle'
}

export interface StreakDay {
  date: string
  classification: DayClassification
}

/**
 * 连续学习天数：从今天往回数，complete/light 计入，rest 桥接不中断；
 * 今天尚未学习不视为中断（先看昨天）；遇到 idle 即中断。
 */
export function computeStreak(todayDate: string, days: StreakDay[]): number {
  const byDate = new Map(days.map((day) => [day.date, day.classification]))
  let streak = 0
  let cursor = dateToDayNumber(todayDate)
  let skippedToday = false
  while (true) {
    const classification = byDate.get(dayNumberToDate(cursor))
    if (classification === 'complete' || classification === 'light') {
      streak += 1
    } else if (classification === 'rest') {
      // 计划休息日：桥接，不计入也不中断。
    } else if (!skippedToday) {
      // 今天还没学：退回昨天继续判断，不算中断。
      skippedToday = true
      cursor -= 1
      continue
    } else {
      break
    }
    skippedToday = true
    cursor -= 1
  }
  return streak
}

export interface CalendarCell {
  date: string
  dayOfWeek: number
  classification: DayClassification
}

/** 最近 weekCount 周的日历网格：列为周（周一开头）、行为周内 7 天，未来日期为 null。 */
export function buildCalendarGrid(
  todayDate: string,
  weekCount: number,
  classifications: ReadonlyMap<string, DayClassification>,
): (CalendarCell | null)[][] {
  const today = dateToDayNumber(todayDate)
  const lastMonday = today - weekdayOf(today)
  const firstMonday = lastMonday - (weekCount - 1) * 7
  const columns: (CalendarCell | null)[][] = []
  for (let week = 0; week < weekCount; week += 1) {
    const column: (CalendarCell | null)[] = []
    for (let dayOfWeek = 0; dayOfWeek < 7; dayOfWeek += 1) {
      const day = firstMonday + week * 7 + dayOfWeek
      if (day > today) {
        column.push(null)
        continue
      }
      const date = dayNumberToDate(day)
      column.push({ date, dayOfWeek, classification: classifications.get(date) ?? 'idle' })
    }
    columns.push(column)
  }
  return columns
}

export interface DueCardProjectionInput {
  entryId: string
  dueAt: number
}

export interface LoadProjectionItem {
  date: string
  /** 已存在卡片确定的到期数量。 */
  definiteDue: number
  /** 新词产生的复习量（按“今日学完新词且均评 Good”的假设估算，PRD 6.4 要求标注“预计”）。 */
  estimatedNewReviews: number
}

/** 未来 7 天负载预览：确定值来自卡片 dueAt；估算值来自新词按 Good 评分的调度投影。 */
export function projectNextWeekLoad(
  todayDate: string,
  now: number,
  dueCards: DueCardProjectionInput[],
  suggestedNewCount: number,
): LoadProjectionItem[] {
  const today = dateToDayNumber(todayDate)
  const items: LoadProjectionItem[] = []
  for (let offset = 1; offset <= 7; offset += 1) {
    const dayStart = startOfToday(now) + offset * 86_400_000
    const dayEnd = dayStart + 86_400_000 - 1
    let definiteDue = 0
    for (const card of dueCards) {
      if (card.dueAt > now && card.dueAt >= dayStart && card.dueAt <= dayEnd) definiteDue += 1
    }
    // 新词 Good 调度：第 1 天到期，再评 Good 后第 4 天到期（1+3）；全部假设会评 Good。
    const estimatedNewReviews = offset === 1 || offset === 4 ? suggestedNewCount : 0
    items.push({ date: dayNumberToDate(today + offset), definiteDue, estimatedNewReviews })
  }
  return items
}

/** 'YYYY-MM-DD' → 自 1970-01-01 起的天数编号（用 UTC 规避时区歧义）。 */
export function dateToDayNumber(date: string): number {
  const [year, month, day] = date.split('-').map(Number)
  if (!year || !month || !day) throw new Error(`非法日期：${date}`)
  return Math.floor(Date.UTC(year, month - 1, day) / 86_400_000)
}

/** 天数编号 → 'YYYY-MM-DD'。 */
export function dayNumberToDate(dayNumber: number): string {
  const value = new Date(dayNumber * 86_400_000)
  const year = value.getUTCFullYear()
  const month = String(value.getUTCMonth() + 1).padStart(2, '0')
  const day = String(value.getUTCDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

/** 0=周一 … 6=周日。 */
function weekdayOf(dayNumber: number): number {
  return (new Date(dayNumber * 86_400_000).getUTCDay() + 6) % 7
}

/** 'YYYY-MM-DD' 的星期编号（0=周一 … 6=周日）。 */
export function weekdayOfDate(date: string): number {
  return weekdayOf(dateToDayNumber(date))
}

/** 业务时区今天的 'YYYY-MM-DD'（仅此一处依赖运行时时间，保持调用点显式传参）。 */
export function todayInBusinessZone(now: number): string {
  const parts = partsInZone(now)
  const month = String(parts.month).padStart(2, '0')
  const day = String(parts.day).padStart(2, '0')
  return `${parts.year}-${month}-${day}`
}
