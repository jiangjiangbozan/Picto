// 复现调度纯函数测试：先记忆、再轮转，保证同一个词不会在后续阶段连续出现。
import { describe, expect, it } from 'vitest'
import {
  countCompletedCycles,
  createCycleState,
  findPresentationStep,
  stageOfCycle,
} from '@/core/studyPresentation'
import type { StudyCycleState } from '@/models/learning'

function remembered(entryId: string, plan: StudyCycleState['plan']): StudyCycleState {
  return {
    ...createCycleState(entryId),
    memoryGrade: 2,
    plan,
    stageIndex: 0,
  }
}

describe('findPresentationStep', () => {
  it('所有词先过记忆，不提前进入复现', () => {
    const states = [createCycleState('a'), remembered('b', ['form', 'meaning'])]
    const step = findPresentationStep(states, ['b'])
    expect(step).toEqual({ entryId: 'a', stage: 'memory' })
  })

  it('记忆全部结束后按 stageQueue 轮转，不在一个词上连续做两遍', () => {
    const states = [
      remembered('a', ['form', 'meaning', 'spelling']),
      remembered('b', ['form', 'meaning', 'spelling']),
    ]
    const queue = ['a', 'b']

    expect(findPresentationStep(states, queue)).toEqual({ entryId: 'a', stage: 'form' })

    // a 完成后移到队尾：下一次先出 b，而不是 a 的 meaning。
    states[0]!.stageIndex = 1
    const rotated = ['b', 'a']
    expect(findPresentationStep(states, rotated)).toEqual({ entryId: 'b', stage: 'form' })
  })

  it('失败/已完成的词从复现队列中跳过', () => {
    const failed = remembered('a', ['form'])
    failed.completed = true
    failed.failed = true
    const pending = remembered('b', ['meaning'])
    expect(findPresentationStep([failed, pending], ['a', 'b'])).toEqual({
      entryId: 'b',
      stage: 'meaning',
    })
  })

  it('阶段推进到 plan 末尾后不再产出复现步骤', () => {
    const state = remembered('a', ['meaning'])
    state.stageIndex = 1
    expect(stageOfCycle(state)).toBeUndefined()
  })

  it('完成数只按单词周期统计，不把内部阶段算进进度', () => {
    const states = [remembered('a', ['form', 'meaning']), createCycleState('b')]
    states[0]!.completed = true
    expect(countCompletedCycles(states)).toBe(1)
  })
})
