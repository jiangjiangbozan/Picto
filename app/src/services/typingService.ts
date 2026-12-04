// 打字练习记录与统计（第七阶段）：typingLogs 只追加，统计独立于 SRS。
import { database } from '@/db/database'
import type { TypingLog, TypingMode } from '@/models/learning'
import { computeAverage } from '@/core/typing'

export interface TypingTotals {
  total: number
  bestWpm: number
  avgWpm: number
  avgAccuracy: number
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
}

export const typingService = {
  /** 记录一次练习（含中途提前结束的文章练习）。 */
  async submitLog(input: TypingSessionInput): Promise<TypingLog> {
    const log: TypingLog = { id: crypto.randomUUID(), createdAt: Date.now(), ...input }
    await database.typingLogs.add(log)
    return log
  },

  /** 累计统计：总数、最好速度、平均速度与平均准确率。 */
  async getTotals(mode?: TypingMode): Promise<TypingTotals> {
    const logs = mode
      ? await database.typingLogs.where('mode').equals(mode).toArray()
      : await database.typingLogs.toArray()
    const best = logs.reduce((max, log) => Math.max(max, log.wpm), 0)
    const averages = computeAverage(logs)
    return { total: logs.length, bestWpm: best, ...averages }
  },

  /** 最近 N 次练习（倒序）。 */
  async listRecent(limit: number): Promise<TypingLog[]> {
    return database.typingLogs.orderBy('createdAt').reverse().limit(limit).toArray()
  },
}
