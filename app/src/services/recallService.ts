// 回忆检查服务（PRD 10.2）：以词条“首次评分时间”为学习时刻，
// 满 24 小时 / 7 天即进入对应阶段检查；每词每阶段只记一次，独立于 SRS 统计。
import Dexie from 'dexie'
import { database } from '@/db/database'
import type { RecallLog } from '@/models/learning'
import type { Entry } from '@/models/word-pack'
import { dueStages, type RecallStage } from '@/core/recall'
import { findEntry } from '@/services/entryCatalog'
import { bookIdOfEntry } from '@/services/studyPlanService'

export interface RecallCheck {
  entry: Entry
  stage: RecallStage
  firstReviewedAt: number
}

export interface RecallStageStats {
  total: number
  recalled: number
  accuracy: number
}

const STAGE_ORDER: Record<RecallStage, number> = { '24h': 0, '7d': 1 }

export const recallService = {
  /**
   * 到期检查项：卡片活跃（非 suspended）且已有评分记录；
   * 同词同阶段已记录的排除；24h 优先，同阶段按首次评分时间升序。
   */
  async getDueChecks(now: number): Promise<RecallCheck[]> {
    const [cards, reviewLogs, recallLogs] = await Promise.all([
      database.cards.toArray(),
      database.reviewLogs.toArray(),
      database.recallLogs.toArray(),
    ])
    const firstByEntry = firstReviewByEntry(reviewLogs)
    const activeEntryIds = new Set(cards.filter((card) => card.state !== 'suspended').map((card) => card.entryId))
    const doneKeys = new Set(recallLogs.map((log) => `${log.entryId}:${log.stage}`))

    const checks: RecallCheck[] = []
    for (const [entryId, firstReviewedAt] of firstByEntry) {
      if (!activeEntryIds.has(entryId)) continue
      const entry = findEntry(entryId)
      if (!entry) continue
      for (const stage of dueStages(firstReviewedAt, now)) {
        if (doneKeys.has(`${entryId}:${stage}`)) continue
        checks.push({ entry, stage, firstReviewedAt })
      }
    }
    return checks.sort(
      (left, right) =>
        STAGE_ORDER[left.stage] - STAGE_ORDER[right.stage] || left.firstReviewedAt - right.firstReviewedAt,
    )
  },

  /** 记录一次回忆结果；同词同阶段重复提交被 [entryId+stage] 唯一索引拒绝，返回 false（幂等）。 */
  async record(entryId: string, stage: RecallStage, recalled: boolean, firstReviewedAt: number): Promise<boolean> {
    const log: RecallLog = {
      id: crypto.randomUUID(),
      entryId,
      stage,
      recalled,
      firstReviewedAt,
      checkedAt: Date.now(),
    }
    try {
      await database.recallLogs.add(log)
      return true
    } catch (error) {
      if (error instanceof Dexie.ConstraintError) return false
      throw error
    }
  },

  /** 分阶段累计正确率（无记录阶段为 0）；传 bookId 时只统计当前学习词书。 */
  async getStats(bookId?: string): Promise<Record<RecallStage, RecallStageStats>> {
    const logs = (await database.recallLogs.toArray()).filter((log) => {
      if (bookId === undefined) return true
      const entry = findEntry(log.entryId)
      return entry ? bookIdOfEntry(entry) === bookId : false
    })
    const stats: Record<RecallStage, RecallStageStats> = {
      '24h': { total: 0, recalled: 0, accuracy: 0 },
      '7d': { total: 0, recalled: 0, accuracy: 0 },
    }
    for (const log of logs) {
      const stage = stats[log.stage]
      stage.total += 1
      if (log.recalled) stage.recalled += 1
      stage.accuracy = stage.recalled / stage.total
    }
    return stats
  },
}

/** 每个词条最早的评分时间（学习时刻）。 */
function firstReviewByEntry(logs: Array<{ entryId: string; reviewedAt: number }>): Map<string, number> {
  const firstByEntry = new Map<string, number>()
  for (const log of logs) {
    const existing = firstByEntry.get(log.entryId)
    if (existing === undefined || log.reviewedAt < existing) firstByEntry.set(log.entryId, log.reviewedAt)
  }
  return firstByEntry
}
