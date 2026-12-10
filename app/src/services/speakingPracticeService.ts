// 口语独立练习服务：练习录音的写入、按话题回看、删除与自评。
// 录音 Blob 只存本机（speakingPracticeLogs，schema v10），不进 JSON 备份，走媒体备份包。
// 与模考的 speakingRecordings（依附 attemptId）解耦：随时练、随时录、随时删。
import { database } from '@/db/database'
import type { SpeakingPracticeLog } from '@/models/speaking-practice'
import type { SpeakingRatings } from '@/models/exam'

export const speakingPracticeService = {
  /** 保存一段练习录音；同一问题多次练习各自成条（按时间排序回看）。 */
  async saveRecording(
    deckId: string,
    part: 1 | 2 | 3,
    questionId: string,
    blob: Blob,
    durationMs: number,
    now: number,
    notes?: string,
  ): Promise<SpeakingPracticeLog> {
    const row: SpeakingPracticeLog = {
      id: `${deckId}__${questionId}__${now}`,
      deckId,
      part,
      questionId,
      blob,
      durationMs,
      ...(notes === undefined || notes.trim().length === 0 ? {} : { notes: notes.trim() }),
      createdAt: now,
    }
    await database.speakingPracticeLogs.add(row)
    return row
  },

  /** 覆盖式更新练习要点草稿（录音停止后补写或修改）。 */
  async updateNotes(id: string, notes: string): Promise<void> {
    const trimmed = notes.trim()
    if (trimmed.length === 0) return
    await database.speakingPracticeLogs.update(id, { notes: trimmed })
  },

  /** 按话题卡回看练习记录（倒序）。 */
  async listByDeck(deckId: string, limit = 50): Promise<SpeakingPracticeLog[]> {
    const rows = await database.speakingPracticeLogs.where('deckId').equals(deckId).reverse().limit(limit).toArray()
    return rows as SpeakingPracticeLog[]
  },

  /** 最近练习（跨话题），练习入口页展示「最近练过」。 */
  async listRecent(limit = 10): Promise<SpeakingPracticeLog[]> {
    const rows = await database.speakingPracticeLogs.orderBy('createdAt').reverse().limit(limit).toArray()
    return rows as SpeakingPracticeLog[]
  },

  /** 覆盖式保存四项自评（1–5）；与模考口语同一套自评口径。 */
  async saveRatings(id: string, ratings: SpeakingRatings): Promise<void> {
    await database.speakingPracticeLogs.update(id, { ratings })
  },

  async remove(id: string): Promise<void> {
    await database.speakingPracticeLogs.delete(id)
  },

  /** 清空某个话题卡的全部练习录音；返回删除条数，供确认对话框展示与结果反馈。 */
  async clearDeck(deckId: string): Promise<number> {
    const rows = await database.speakingPracticeLogs.where('deckId').equals(deckId).toArray()
    await database.speakingPracticeLogs.where('deckId').equals(deckId).delete()
    return rows.length
  },

  /** 各话题卡的录音条数（列表页展示「练过几条」）。 */
  async getDeckCounts(): Promise<Record<string, number>> {
    const counts: Record<string, number> = {}
    await database.speakingPracticeLogs.each((row) => {
      counts[row.deckId] = (counts[row.deckId] ?? 0) + 1
    })
    return counts
  },

  /**
   * 自评趋势：最近 10 条有自评的练习 vs 全部有自评记录，四项均值对比。
   * 只聚合考生自己的打分（1–5），不推导分数；样本不足时两个均值可能相同，由调用方说明。
   */
  async getRatingsTrend(): Promise<SpeakingRatingsTrend> {
    const rows = (await database.speakingPracticeLogs.orderBy('createdAt').toArray()).filter(
      (row) => row.ratings !== undefined,
    ) as (SpeakingPracticeLog & { ratings: SpeakingRatings })[]
    const average = (slice: (typeof rows)[number][]): SpeakingRatings | null => {
      if (slice.length === 0) return null
      const sum = slice.reduce(
        (acc, row) => ({
          fluency: acc.fluency + row.ratings.fluency,
          vocabulary: acc.vocabulary + row.ratings.vocabulary,
          grammar: acc.grammar + row.ratings.grammar,
          pronunciation: acc.pronunciation + row.ratings.pronunciation,
        }),
        { fluency: 0, vocabulary: 0, grammar: 0, pronunciation: 0 },
      )
      return {
        fluency: round1(sum.fluency / slice.length),
        vocabulary: round1(sum.vocabulary / slice.length),
        grammar: round1(sum.grammar / slice.length),
        pronunciation: round1(sum.pronunciation / slice.length),
      }
    }
    const recent = rows.slice(-10)
    return {
      overall: average(rows),
      recent: average(recent),
      recentSample: recent.length,
      totalSample: rows.length,
    }
  },
}

export interface SpeakingRatingsTrend {
  overall: SpeakingRatings | null
  recent: SpeakingRatings | null
  recentSample: number
  totalSample: number
}

function round1(value: number): number {
  return Math.round(value * 10) / 10
}
