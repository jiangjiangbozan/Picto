// 队列构建纯函数测试（PRD 6.3）：到期 learning 优先、review 按到期时间、
// 新词在到期之后且不超过目标、light 模式只取 5 张。
import { describe, expect, it } from 'vitest'
import { buildQueue, LIGHT_MODE_CARD_LIMIT } from '@/core/queue'
import type { QueueBuildInput } from '@/core/queue'

function makeInput(overrides: Partial<QueueBuildInput> = {}): QueueBuildInput {
  return {
    dueLearningEntryIds: ['learn-1', 'learn-2'],
    dueReviewEntryIds: ['rev-1', 'rev-2', 'rev-3'],
    newEntryIds: ['new-1', 'new-2', 'new-3', 'new-4'],
    dailyNewGoal: 2,
    mode: 'mixed',
    ...overrides,
  }
}

describe('队列构建', () => {
  it('mixed：learning 优先，其次 review 按到期顺序，最后补新词且不超过目标', () => {
    const result = buildQueue(makeInput())
    expect(result.entryIds).toEqual(['learn-1', 'learn-2', 'rev-1', 'rev-2', 'rev-3', 'new-1', 'new-2'])
    expect(result.dueLearningCount).toBe(2)
    expect(result.dueReviewCount).toBe(3)
    expect(result.newCount).toBe(2)
  })

  it('review 模式：只含到期卡，不含新词', () => {
    const result = buildQueue(makeInput({ mode: 'review' }))
    expect(result.entryIds).toEqual(['learn-1', 'learn-2', 'rev-1', 'rev-2', 'rev-3'])
    expect(result.newCount).toBe(0)
  })

  it('new 模式：只含新词且不超过每日目标', () => {
    const result = buildQueue(makeInput({ mode: 'new' }))
    expect(result.entryIds).toEqual(['new-1', 'new-2'])
    expect(result.dueLearningCount).toBe(0)
    expect(result.dueReviewCount).toBe(0)
  })

  it('light 模式：只取前 5 张到期卡，learning 优先，不塞新词', () => {
    const result = buildQueue(
      makeInput({ mode: 'light', dueLearningEntryIds: ['l1', 'l2', 'l3'], dueReviewEntryIds: ['r1', 'r2', 'r3', 'r4'] }),
    )
    expect(result.entryIds).toEqual(['l1', 'l2', 'l3', 'r1', 'r2'])
    expect(result.entryIds.length).toBe(LIGHT_MODE_CARD_LIMIT)
    expect(result.newCount).toBe(0)
  })

  it('每日新词目标为 0 时不塞新词', () => {
    const result = buildQueue(makeInput({ dailyNewGoal: 0 }))
    expect(result.entryIds).toEqual(['learn-1', 'learn-2', 'rev-1', 'rev-2', 'rev-3'])
  })

  it('无到期卡时 mixed 只含新词', () => {
    const result = buildQueue(makeInput({ dueLearningEntryIds: [], dueReviewEntryIds: [] }))
    expect(result.entryIds).toEqual(['new-1', 'new-2'])
  })
})
