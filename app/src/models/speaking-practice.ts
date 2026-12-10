// 口语独立练习数据模型（schema v10）：话题卡练习的录音与自评。
// 与模考的 speakingRecordings（依附 attemptId）解耦：练习录音独立成表，随时练随时录。
// 录音是用户声音、无法重建：Blob 直接入库，仅存本机，不进 JSON 备份，走媒体备份包。
import type { SpeakingRatings } from '@/models/exam'

/** 一个话题卡组：Part1 简答 / Part2 独白（卡片） / Part3 讨论。 */
export interface SpeakingDeck {
  /** spk-001 起，全局唯一。 */
  id: string
  title: string
  /** Part 1 问题（2 条以上）。 */
  part1: string[]
  /** Part 2 卡片：话题句 + 应涵盖的要点提示。 */
  part2: { topic: string; prompts: string[] }
  /** Part 3 讨论问题（2 条以上）。 */
  part3: string[]
}

export interface SpeakingPracticeLog {
  id: string
  /** 话题卡组 id（packs/speaking）。 */
  deckId: string
  /** 1 = Part 1 简答；2 = Part 2 独白；3 = Part 3 讨论。 */
  part: 1 | 2 | 3
  /** 话题内问题 id。 */
  questionId: string
  blob: Blob
  durationMs: number
  /** Part 2 准备期写下的要点草稿（可选）：随练习录音一起保存，回放时对照。 */
  notes?: string
  /** 四项自评（1–5，考生自己打）；与模考口语同一套口径。 */
  ratings?: SpeakingRatings
  createdAt: number
}
