// 听写服务：作答记录写入与统计（PRD 8.1）。
// 听写结果独立统计，不写入卡片、不触发 SRS 调度、不计入 IELTS Listening 模考成绩。
import { database } from '@/db/database'
import type { DictationLog } from '@/models/learning'
import type { DictationMode, DictationPolicy } from '@/core/dictation'

export interface DictationStats {
  total: number
  correct: number
  /** 0–1 的正确率，无记录时为 0。 */
  accuracy: number
}

export interface SubmitAnswerInput {
  entryId: string
  mode: DictationMode
  policy: DictationPolicy
  answer: string
  correct: boolean
}

export const dictationService = {
  /** 追加一条作答记录；只追加，不提供更新与删除接口（general-agents 7.9）。 */
  async submitAnswer(input: SubmitAnswerInput): Promise<void> {
    const log: DictationLog = {
      id: crypto.randomUUID(),
      createdAt: Date.now(),
      ...input,
    }
    await database.dictationLogs.add(log)
  },

  /** 累计统计：总题数、正确数、正确率。 */
  async getOverallStats(): Promise<DictationStats> {
    const logs = await database.dictationLogs.toArray()
    const total = logs.length
    const correct = logs.filter((log) => log.correct).length
    return { total, correct, accuracy: total === 0 ? 0 : correct / total }
  },

  /** 按词条统计：用于“哪些词总是拼错”的复盘（独立于 SRS 状态）。 */
  async getEntryStats(): Promise<Map<string, DictationStats>> {
    const logs = await database.dictationLogs.toArray()
    const stats = new Map<string, DictationStats>()
    for (const log of logs) {
      const entry = stats.get(log.entryId) ?? { total: 0, correct: 0, accuracy: 0 }
      entry.total += 1
      if (log.correct) entry.correct += 1
      entry.accuracy = entry.correct / entry.total
      stats.set(log.entryId, entry)
    }
    return stats
  },
}
