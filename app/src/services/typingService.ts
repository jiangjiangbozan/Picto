// 打字练习记录与统计（第七阶段）：typingLogs 只追加，统计独立于 SRS。
import { database } from '@/db/database'
import type { TypingLog, TypingMode } from '@/models/learning'
import { computeAverage, topErrorChars, type ErrorCharStat } from '@/core/typing'

export interface TypingTotals {
  total: number
  bestWpm: number
  avgWpm: number
  avgAccuracy: number
  /** 全历史聚合的常错字符 Top3（字符 → 次数）。 */
  topErrors: ErrorCharStat[]
}

export interface TypingSessionInput {
  mode: TypingMode
  sourceId: string
  wpm: number
  accuracy: number
  goalWpm: number
  durationMs: number
  totalChars: number
  errors: number
  errorCounts?: Record<string, number>
}

export const typingService = {
  /** 记录一次练习（含中途提前结束的文章练习）。 */
  async submitLog(input: TypingSessionInput): Promise<TypingLog> {
    // errorCounts 可能来自 Vue 响应式 Proxy，IndexedDB 结构化克隆不支持 Proxy，
    // 必须先展开成普通对象再入库（DataCloneError 的来源）。
    const log: TypingLog = {
      id: crypto.randomUUID(),
      createdAt: Date.now(),
      ...input,
      ...(input.errorCounts ? { errorCounts: { ...input.errorCounts } } : {}),
    }
    await database.typingLogs.add(log)
    return log
  },

  /** 累计统计：总数、最好速度、平均速度、平均准确率与常错字符。 */
  async getTotals(mode?: TypingMode): Promise<TypingTotals> {
    const logs = mode
      ? await database.typingLogs.where('mode').equals(mode).toArray()
      : await database.typingLogs.toArray()
    const best = logs.reduce((max, log) => Math.max(max, log.wpm), 0)
    const averages = computeAverage(logs)
    const merged: Record<string, number> = {}
    for (const log of logs) {
      for (const [char, count] of Object.entries(log.errorCounts ?? {})) {
        merged[char] = (merged[char] ?? 0) + count
      }
    }
    return { total: logs.length, bestWpm: best, ...averages, topErrors: topErrorChars(merged, 3) }
  },

  /** 最近 N 次练习（倒序）。 */
  async listRecent(limit: number): Promise<TypingLog[]> {
    return database.typingLogs.orderBy('createdAt').reverse().limit(limit).toArray()
  },
}
