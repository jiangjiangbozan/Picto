// 口语录音服务（schema v8）：录音 Blob 直接入库，仅存本机、不上传、不进 JSON 备份。
// 主键用「作答 ID + 题号」拼成稳定值，重录即覆盖，避免同一题堆积多份音频。
import { database } from '@/db/database'
import type { SpeakingRatings, SpeakingRecording } from '@/models/exam'

/** 录音主键：同一题重录覆盖旧文件，与 unique [attemptId+questionId] 索引口径一致。 */
function recordingId(attemptId: string, questionId: string): string {
  return `${attemptId}__${questionId}`
}

export const speakingService = {
  async save(input: {
    attemptId: string
    questionId: string
    blob: Blob
    durationMs: number
  }): Promise<SpeakingRecording> {
    const record: SpeakingRecording = {
      id: recordingId(input.attemptId, input.questionId),
      attemptId: input.attemptId,
      questionId: input.questionId,
      blob: input.blob,
      durationMs: input.durationMs,
      createdAt: Date.now(),
    }
    await database.speakingRecordings.put(record)
    return record
  },

  async get(attemptId: string, questionId: string): Promise<SpeakingRecording | undefined> {
    return database.speakingRecordings.get(recordingId(attemptId, questionId))
  },

  /** 一次作答的全部录音，按录制时间升序，便于成绩单按题号展示。 */
  async listByAttempt(attemptId: string): Promise<SpeakingRecording[]> {
    const rows = await database.speakingRecordings.where('attemptId').equals(attemptId).toArray()
    return rows.sort((a, b) => a.createdAt - b.createdAt)
  },

  /** 写入四项自评分；录音不存在时返回 false，由调用方提示先录音。 */
  async rate(attemptId: string, questionId: string, ratings: SpeakingRatings): Promise<boolean> {
    const id = recordingId(attemptId, questionId)
    const existing = await database.speakingRecordings.get(id)
    if (!existing) return false
    await database.speakingRecordings.update(id, { ratings })
    return true
  },

  async remove(attemptId: string, questionId: string): Promise<void> {
    await database.speakingRecordings.delete(recordingId(attemptId, questionId))
  },
}
