// 历史周报服务（schema v11）：按业务时区周一为键的幂等快照与翻阅。
// 快照只增不改历史：同一周重复生成时覆盖同键记录（本周数据还在变），往周记录永不触碰。
import { database } from '@/db/database'
import { weekStartOf } from '@/core/weeklyReview'
import type { WeeklySnapshot } from '@/models/weekly-snapshot'

export const weeklySnapshotService = {
  /**
   * 本周快照（幂等）：同一周内重复调用覆盖同键记录；返回是否新建（false=覆盖本周已有快照）。
   * 数据由调用方从统计页现成来源传入，本服务不重复聚合。
   */
  async snapshotIfDue(
    input: Omit<WeeklySnapshot, 'weekStart' | 'createdAt'>,
    now: number,
  ): Promise<{ created: boolean }> {
    const weekStart = weekStartOf(now)
    const existing = await database.weeklySnapshots.get(weekStart)
    const row: WeeklySnapshot = { weekStart, ...input, createdAt: now }
    await database.weeklySnapshots.put(row)
    return { created: existing === undefined }
  },

  /** 最近若干周的快照（按周起始日倒序）。 */
  async list(limit = 8): Promise<WeeklySnapshot[]> {
    const rows = await database.weeklySnapshots.orderBy('createdAt').reverse().limit(limit).toArray()
    return rows.sort((a, b) => (a.weekStart < b.weekStart ? 1 : -1))
  },

  /** 删除某一周的快照（历史复盘里手动清理用）。 */
  async remove(weekStart: string): Promise<void> {
    await database.weeklySnapshots.delete(weekStart)
  },
}
