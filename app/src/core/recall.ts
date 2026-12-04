// 回忆检查纯函数（PRD 10.2 验收：记录 24 小时与 7 日回忆结果）。
// 口径：以词条“首次评分时间”为学习时刻，学习满 24 小时 / 7 天起进入对应阶段检查；
// 每个词条每个阶段只记录一次，结果独立统计，不影响 SRS 调度。
export type RecallStage = '24h' | '7d'

export const STAGE_AFTER_MS: Record<RecallStage, number> = {
  '24h': 24 * 60 * 60 * 1000,
  '7d': 7 * 24 * 60 * 60 * 1000,
}

/** 该词条在 now 时刻是否已到某阶段的检查窗口（首次评分后满时长即到期，不设过期）。 */
export function isStageDue(firstReviewedAt: number, stage: RecallStage, now: number): boolean {
  return now - firstReviewedAt >= STAGE_AFTER_MS[stage]
}

/** 同时到期的阶段（24h 满即 24h 到期；满 7 天两阶段均到期，各记一次）。 */
export function dueStages(firstReviewedAt: number, now: number): RecallStage[] {
  const stages: RecallStage[] = []
  if (isStageDue(firstReviewedAt, '24h', now)) stages.push('24h')
  if (isStageDue(firstReviewedAt, '7d', now)) stages.push('7d')
  return stages
}
