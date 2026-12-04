// 回忆检查纯函数测试（PRD 10.2）：首次评分满 24 小时 / 7 天进入对应阶段，各记一次。
import { describe, expect, it } from 'vitest'
import { dueStages, isStageDue } from '@/core/recall'

const T = 1_700_000_000_000
const HOUR = 3_600_000
const DAY = 24 * HOUR

describe('阶段到期判定', () => {
  it('未满 24 小时两阶段均未到期', () => {
    expect(dueStages(T, T + 23 * HOUR)).toEqual([])
  })

  it('满 24 小时仅 24h 到期', () => {
    expect(isStageDue(T, '24h', T + 24 * HOUR)).toBe(true)
    expect(dueStages(T, T + 24 * HOUR)).toEqual(['24h'])
  })

  it('满 7 天两阶段均到期（各记一次）', () => {
    expect(dueStages(T, T + 7 * DAY)).toEqual(['24h', '7d'])
  })

  it('超过 7 天仍在窗口内（不设过期）', () => {
    expect(dueStages(T, T + 30 * DAY)).toEqual(['24h', '7d'])
  })
})
