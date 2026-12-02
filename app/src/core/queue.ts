// 队列构建规则（PRD 6.3 / 6.4）：纯函数，输入均已排序，输出一次学习会话的队列快照。
// - 到期的 learning 卡优先，其次到期的 review 卡按 dueAt 从早到晚。
// - 新词在到期复习之后补充，数量不超过 dailyNewGoal；系统只给建议，不自动篡改到期时间。
// - light 模式只取前 5 张到期卡，不塞新词。
import type { SessionMode } from '@/models/learning'

export const LIGHT_MODE_CARD_LIMIT = 5

export interface QueueBuildInput {
  /** 已按 dueAt 升序排序。 */
  dueLearningEntryIds: string[]
  /** 已按 dueAt 升序排序。 */
  dueReviewEntryIds: string[]
  /** 按词包顺序排列。 */
  newEntryIds: string[]
  dailyNewGoal: number
  mode: SessionMode
}

export interface QueueBuildResult {
  entryIds: string[]
  dueLearningCount: number
  dueReviewCount: number
  newCount: number
}

export function buildQueue(input: QueueBuildInput): QueueBuildResult {
  const { dueLearningEntryIds, dueReviewEntryIds, newEntryIds, dailyNewGoal, mode } = input

  switch (mode) {
    case 'new': {
      const pickedNew = pickNewCards(newEntryIds, dailyNewGoal)
      return {
        entryIds: pickedNew,
        dueLearningCount: 0,
        dueReviewCount: 0,
        newCount: pickedNew.length,
      }
    }
    case 'review': {
      return {
        entryIds: [...dueLearningEntryIds, ...dueReviewEntryIds],
        dueLearningCount: dueLearningEntryIds.length,
        dueReviewCount: dueReviewEntryIds.length,
        newCount: 0,
      }
    }
    case 'light': {
      const entryIds = [...dueLearningEntryIds, ...dueReviewEntryIds].slice(0, LIGHT_MODE_CARD_LIMIT)
      const dueLearningCount = Math.min(dueLearningEntryIds.length, LIGHT_MODE_CARD_LIMIT)
      const dueReviewCount = Math.min(dueReviewEntryIds.length, LIGHT_MODE_CARD_LIMIT - dueLearningCount)
      return { entryIds, dueLearningCount, dueReviewCount, newCount: 0 }
    }
    case 'mixed': {
      const pickedNew = pickNewCards(newEntryIds, dailyNewGoal)
      return {
        entryIds: [...dueLearningEntryIds, ...dueReviewEntryIds, ...pickedNew],
        dueLearningCount: dueLearningEntryIds.length,
        dueReviewCount: dueReviewEntryIds.length,
        newCount: pickedNew.length,
      }
    }
  }
}

function pickNewCards(newEntryIds: string[], dailyNewGoal: number): string[] {
  return newEntryIds.slice(0, Math.max(0, dailyNewGoal))
}
