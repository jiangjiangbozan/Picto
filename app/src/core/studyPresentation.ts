// 学习呈现调度（纯函数）：把「一个词连续做完所有复现」改成跨单词交错呈现。
// 记忆卡先整轮过一遍，确保每个词都先有一次完整语境；之后按 stageQueue 轮转，
// 每次只让一个词前进一个复现阶段，使它在本轮的下一次出现至少隔着其他待复现词。
// 这样既不改变「一次周期只写一条 SRS」的契约，也能在刷新后由持久化状态恢复。
import type { StudyCycleState } from '@/models/learning'
import type { ReinforcementStage } from '@/core/studyCycle'

export type StudyPresentationStage = 'memory' | ReinforcementStage

export interface StudyPresentationStep {
  entryId: string
  stage: StudyPresentationStage
}

export function createCycleState(entryId: string): StudyCycleState {
  return {
    entryId,
    plan: [],
    stageIndex: 0,
    completed: false,
    failed: false,
  }
}

/** 由一个词当前的持久化状态推导它下一步该出现的形式；已完成/失败返回 undefined。 */
export function stageOfCycle(state: StudyCycleState): StudyPresentationStage | undefined {
  if (state.completed || state.failed) return undefined
  if (state.memoryGrade === undefined) return 'memory'
  return state.plan[state.stageIndex]
}

/**
 * 当前应展示的步骤：
 * 1. 未评分的记忆卡优先，按词书队列顺序；
 * 2. 记忆阶段全部结束后，按 stageQueue 轮转复现；
 * 3. stageQueue 中已完成或失效的词跳过，避免刷新后卡死。
 */
export function findPresentationStep(
  states: StudyCycleState[],
  stageQueue: string[],
): StudyPresentationStep | undefined {
  const memory = states.find((state) => stageOfCycle(state) === 'memory')
  if (memory) return { entryId: memory.entryId, stage: 'memory' }

  const statesById = new Map(states.map((state) => [state.entryId, state]))
  for (const entryId of stageQueue) {
    const state = statesById.get(entryId)
    const stage = state ? stageOfCycle(state) : undefined
    if (stage && stage !== 'memory') return { entryId, stage }
  }
  return undefined
}

/** 已完成周期数；学习页进度按单词而不是内部阶段计数。 */
export function countCompletedCycles(states: StudyCycleState[]): number {
  return states.filter((state) => state.completed).length
}

/** 还有多少个单词没有结束周期，用于判断“最后一张”而不再依赖队列游标。 */
export function countRemainingCycles(states: StudyCycleState[]): number {
  return states.filter((state) => !state.completed).length
}
