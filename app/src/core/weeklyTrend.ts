// 跨周趋势（纯函数）：把历史周报快照的数字列转成升序点序，供 Sparkline 折线消费。
// 口径：按 weekStart 升序；模考均分与打字 WPM 缺失的周保留 null（折线断开），
// 新学/复习缺失按 0 处理（没学就是 0，不是缺数据）。
import type { WeeklySnapshot } from '@/models/weekly-snapshot'

export interface WeeklyTrendPoint {
  weekStart: string
  value: number | null
}

export interface WeeklyTrend {
  newLearned: WeeklyTrendPoint[]
  reviewCount: WeeklyTrendPoint[]
  examAverage: WeeklyTrendPoint[]
  typingWpm: WeeklyTrendPoint[]
}

function points(snapshots: WeeklySnapshot[], pick: (row: WeeklySnapshot) => number | null, zeroIfMissing: boolean): WeeklyTrendPoint[] {
  return [...snapshots]
    .sort((a, b) => (a.weekStart < b.weekStart ? -1 : 1))
    .map((row) => {
      const value = pick(row)
      return { weekStart: row.weekStart, value: value === null && zeroIfMissing ? 0 : value }
    })
}

export function buildWeeklyTrend(snapshots: WeeklySnapshot[]): WeeklyTrend {
  return {
    newLearned: points(snapshots, (row) => row.newLearned, true),
    reviewCount: points(snapshots, (row) => row.reviewCount, true),
    examAverage: points(snapshots, (row) => row.examAverage, false),
    typingWpm: points(snapshots, (row) => row.typingWpm, false),
  }
}
