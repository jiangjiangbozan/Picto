// 审核服务测试：决定幂等覆盖、待审核口径、统计与导出。
// fake-indexeddb 提供真实 IndexedDB 运行时，Dexie 为真实依赖。
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { database } from '@/db/database'
import { qualityService } from '@/services/qualityService'

const { mockGetPack } = vi.hoisted(() => ({
  mockGetPack: vi.fn<() => { entries: Array<{ id: string; lemma: string; qualityStatus: string }> }>(),
}))
vi.mock('@/packs/environment-60', () => ({ getPack: mockGetPack }))

const FIXED_ENTRIES = [
  { id: 'x-001', lemma: 'alpha', qualityStatus: 'unreviewed' },
  { id: 'x-002', lemma: 'beta', qualityStatus: 'unreviewed' },
  { id: 'x-003', lemma: 'gamma', qualityStatus: 'accepted' },
] as Array<{ id: string; lemma: string; qualityStatus: string }>

beforeEach(async () => {
  mockGetPack.mockReturnValue({ entries: FIXED_ENTRIES })
  await database.wordReviews.clear()
})

afterEach(async () => {
  vi.useRealTimers()
  await database.wordReviews.clear()
})

describe('qualityService', () => {
  it('记录并覆盖同词条决定（幂等，只保留最新）', async () => {
    await qualityService.review('x-001', 'accepted')
    await qualityService.review('x-001', 'rejected', '释义不准确')
    const reviews = await qualityService.listReviews()
    expect(reviews).toHaveLength(1)
    expect(reviews[0]?.status).toBe('rejected')
    expect(reviews[0]?.note).toBe('释义不准确')
  })

  it('getStats：pending 只统计 unreviewed 且无本地决定的词条', async () => {
    await qualityService.review('x-001', 'accepted')
    const stats = await qualityService.getStats()
    expect(stats.total).toBe(3)
    expect(stats.pending).toBe(1)
    expect(stats.accepted).toBe(2) // 本地决定 1 + 词包 accepted 1
    expect(stats.rejected).toBe(0)
  })

  it('exportDecisions 返回全部决定与导出时间', async () => {
    await qualityService.review('x-002', 'rejected', '重复词')
    const payload = await qualityService.exportDecisions()
    expect(payload.reviews).toHaveLength(1)
    expect(payload.reviews[0]?.entryId).toBe('x-002')
    expect(payload.exportedAt).toBeGreaterThan(0)
  })
})
