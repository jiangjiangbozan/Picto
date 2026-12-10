// 历史周报快照（schema v11）：每周的复盘文案与其数字快照。
// weekStart 为业务时区（Asia/Shanghai）当周的周一日期（YYYY-MM-DD），同一周重复快照覆盖（幂等）。
// 文案由 core/weeklyReview 生成；只存本机，随 JSON 备份导出。

/** 一份周报快照：数字与文案都来自快照时刻的既有统计，不回填、不改写。 */
export interface WeeklySnapshot {
  /** 业务时区当周周一（YYYY-MM-DD），主键。 */
  weekStart: string
  text: string
  newLearned: number
  reviewCount: number
  examAverage: number | null
  typingWpm: number | null
  streak: number
  createdAt: number
}
