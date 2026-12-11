// SimpleSrsV1 纯函数测试（PRD 6.6 必测逻辑）：
// 三档评分、10 分钟短间隔、learning 重复 Again 的顺延行为、
// easeFactor 上下限、180 天上限、intervalDays 取整与状态迁移。
import { describe, expect, it } from 'vitest'
import {
  createNewCard,
  INITIAL_EASE_FACTOR,
  MAX_EASE_FACTOR,
  MAX_INTERVAL_DAYS,
  MIN_EASE_FACTOR,
  schedule,
  TEN_MINUTES_MS,
} from '@/core/srs'
import type { Card } from '@/models/learning'

/** 固定基准时间，断言不依赖运行时刻。 */
const NOW = 1_700_000_000_000

function makeCard(overrides: Partial<Card> = {}): Card {
  return {
    ...createNewCard('es-001', NOW),
    ...overrides,
  }
}

describe('SimpleSrsV1 调度规则', () => {
  it('新卡评 Again：回 learning，10 分钟后到期，lapses+1，easeFactor-0.2', () => {
    const result = schedule(makeCard(), 1, NOW)
    expect(result.card.state).toBe('learning')
    expect(result.nextDueAt).toBe(NOW + TEN_MINUTES_MS)
    expect(result.nextIntervalDays).toBe(0)
    expect(result.card.lapses).toBe(1)
    expect(result.card.easeFactor).toBeCloseTo(INITIAL_EASE_FACTOR - 0.2)
  })

  it('learning 卡重复评 Again：一律再顺延 10 分钟，不做更短间隔递减', () => {
    const first = schedule(makeCard(), 1, NOW)
    const second = schedule(first.card, 1, NOW + 1000)
    expect(second.card.state).toBe('learning')
    expect(second.nextDueAt).toBe(NOW + 1000 + TEN_MINUTES_MS)
    expect(second.nextIntervalDays).toBe(0)
  })

  it('复习卡评 Again：重置回 learning，不删除历史（reps/lapses 保留）', () => {
    const reviewCard = makeCard({ state: 'review', intervalDays: 4, reps: 3, lapses: 1 })
    const result = schedule(reviewCard, 1, NOW)
    expect(result.card.state).toBe('learning')
    expect(result.card.intervalDays).toBe(0)
    expect(result.card.reps).toBe(4)
    expect(result.card.lapses).toBe(2)
  })

  it('新卡评 Good：1 天后到期，进入 review', () => {
    const result = schedule(makeCard(), 2, NOW)
    expect(result.card.state).toBe('review')
    expect(result.nextIntervalDays).toBe(1)
    expect(result.nextDueAt).toBe(NOW + 1 * 86_400_000)
  })

  it('新卡评 Easy：3 天后到期', () => {
    const result = schedule(makeCard(), 3, NOW)
    expect(result.card.state).toBe('review')
    expect(result.nextIntervalDays).toBe(3)
  })

  it('设置里的遗忘曲线参数会改变 Again/Good/Easy 的首次间隔', () => {
    const policy = { againDelayMinutes: 25, goodFirstIntervalDays: 2, easyFirstIntervalDays: 5 }
    expect(schedule(makeCard(), 1, NOW, policy).nextDueAt).toBe(NOW + 25 * 60 * 1000)
    expect(schedule(makeCard(), 2, NOW, policy).nextIntervalDays).toBe(2)
    expect(schedule(makeCard(), 3, NOW, policy).nextIntervalDays).toBe(5)
  })

  it('复习卡上次间隔 1 天评 Good：3 天', () => {
    const result = schedule(makeCard({ state: 'review', intervalDays: 1, reps: 1 }), 2, NOW)
    expect(result.nextIntervalDays).toBe(3)
  })

  it('复习卡评 Good：intervalDays × easeFactor 四舍五入', () => {
    const result = schedule(makeCard({ state: 'review', intervalDays: 4, easeFactor: 2.5 }), 2, NOW)
    expect(result.nextIntervalDays).toBe(10)
  })

  it('复习卡评 Easy：intervalDays × easeFactor × 1.3 四舍五入', () => {
    const result = schedule(makeCard({ state: 'review', intervalDays: 10, easeFactor: 2.5 }), 3, NOW)
    expect(result.nextIntervalDays).toBe(33)
  })

  it('easeFactor 不低于 1.3：连续 Again 不再降低', () => {
    const lowCard = makeCard({ easeFactor: MIN_EASE_FACTOR })
    const result = schedule(lowCard, 1, NOW)
    expect(result.card.easeFactor).toBe(MIN_EASE_FACTOR)
  })

  it('复习间隔上限 180 天', () => {
    const result = schedule(
      makeCard({ state: 'review', intervalDays: 120, easeFactor: MAX_EASE_FACTOR }),
      2,
      NOW,
    )
    expect(result.nextIntervalDays).toBe(MAX_INTERVAL_DAYS)
  })

  it('每次评分 reps+1 并记录 lastGrade 与 lastReviewedAt', () => {
    const result = schedule(makeCard(), 2, NOW)
    expect(result.card.reps).toBe(1)
    expect(result.card.lastGrade).toBe(2)
    expect(result.card.lastReviewedAt).toBe(NOW)
  })
})
