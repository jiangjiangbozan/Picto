// 回忆检查服务测试：到期计算（首次评分口径）、防重记录、分阶段统计。
// fake-indexeddb 提供真实 IndexedDB 运行时，Dexie 为真实依赖。
import 'fake-indexeddb/auto'
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createNewCard } from '@/core/srs'
import { database } from '@/db/database'
import { ensurePack } from '@/packs/environment-60'
import { recallService } from '@/services/recallService'

// 词库替换后旧词条（es-*）不存在，到期检查会回查词包，故直接取当前词包中的两个真实词条。
// 词包按需加载（D44）：样例在 beforeAll 中加载后赋值。
let ENTRY_A = ''
let ENTRY_B = ''
beforeAll(async () => {
  const entries = (await ensurePack()).entries
  ENTRY_A = entries[0]!.id
  ENTRY_B = entries[1]!.id
})
const T = 1_700_000_000_000
const DAY = 24 * 3_600_000

beforeEach(async () => {
  await database.delete()
  await database.open()
})

afterEach(async () => {
  await database.delete()
})

async function seedLearnedCard(entryId: string, firstReviewedAt: number): Promise<void> {
  await database.cards.put({ ...createNewCard(entryId, firstReviewedAt), state: 'review', dueAt: firstReviewedAt + DAY })
  await database.reviewLogs.add({
    id: `log-${entryId}`,
    entryId,
    grade: 2,
    reviewedAt: firstReviewedAt,
    previousDueAt: 0,
    nextDueAt: firstReviewedAt + DAY,
    sessionId: 's-1',
  })
}

describe('到期检查', () => {
  it('满 24 小时且未记录时进入 24h 检查；已记录的排除', async () => {
    await seedLearnedCard(ENTRY_A, T)
    const now = T + 24 * 3_600_000
    const checks = await recallService.getDueChecks(now)
    expect(checks).toHaveLength(1)
    expect(checks[0]).toMatchObject({ stage: '24h' })
    expect(checks[0]?.entry.id).toBe(ENTRY_A)

    await recallService.record(ENTRY_A, '24h', true, T)
    expect(await recallService.getDueChecks(now)).toHaveLength(0)
  })

  it('满 7 天两阶段各一条；按首次评分时间升序', async () => {
    await seedLearnedCard(ENTRY_A, T)
    await seedLearnedCard(ENTRY_B, T + DAY)
    const checks = await recallService.getDueChecks(T + 8 * DAY)
    expect(checks).toHaveLength(4)
    expect(checks.filter((check) => check.stage === '24h')).toHaveLength(2)
    expect(checks.filter((check) => check.stage === '7d')).toHaveLength(2)
    expect(checks.map((check) => `${check.entry.id}:${check.stage}`)).toEqual([
      `${ENTRY_A}:24h`,
      `${ENTRY_B}:24h`,
      `${ENTRY_A}:7d`,
      `${ENTRY_B}:7d`,
    ])
  })

  it('未满 24 小时不进入检查', async () => {
    await seedLearnedCard(ENTRY_A, T)
    expect(await recallService.getDueChecks(T + 12 * 3_600_000)).toHaveLength(0)
  })

  it('suspended 卡片不进入检查', async () => {
    await seedLearnedCard(ENTRY_A, T)
    await database.cards.update(ENTRY_A, { state: 'suspended' })
    expect(await recallService.getDueChecks(T + 24 * 3_600_000)).toHaveLength(0)
  })
})

describe('记录与统计', () => {
  it('同词同阶段重复记录被唯一索引拒绝', async () => {
    const first = await recallService.record(ENTRY_A, '24h', true, T)
    const second = await recallService.record(ENTRY_A, '24h', false, T)
    expect(first).toBe(true)
    expect(second).toBe(false)
    expect(await database.recallLogs.count()).toBe(1)
  })

  it('分阶段累计正确率正确', async () => {
    await recallService.record(ENTRY_A, '24h', true, T)
    await recallService.record(ENTRY_B, '24h', false, T)
    await recallService.record(ENTRY_A, '7d', true, T)

    const stats = await recallService.getStats()
    expect(stats['24h']).toMatchObject({ total: 2, recalled: 1, accuracy: 0.5 })
    expect(stats['7d']).toMatchObject({ total: 1, recalled: 1, accuracy: 1 })
  })
})
