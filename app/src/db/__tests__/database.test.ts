// Dexie schema 与评分事务的行为测试（PRD 6.2 / 10.3）。
// 用 fake-indexeddb 提供真实 IndexedDB 实现，验证索引命中、事务原子性与防重；
// 这不是 mock 边界冒充覆盖：Dexie 本身是真实依赖，仅替换底层 IndexedDB 运行时。
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DAY_MS, createNewCard } from '@/core/srs'
import { database } from '@/db/database'
import { getPack } from '@/packs/environment-60'
import { bootstrapPack } from '@/services/packService'
import { settingsService } from '@/services/settingsService'
import { studyService } from '@/services/studyService'

const NOW = 1_700_000_000_000

beforeEach(async () => {
  await database.delete()
  await database.open()
})

afterEach(async () => {
  await database.delete()
})

describe('Dexie schema', () => {
  it('[state+dueAt] 复合索引只命中到期卡，new 与未到期卡不混入', async () => {
    await database.cards.bulkPut([
      createNewCard('es-001', NOW), // new，dueAt=0
      { ...createNewCard('es-002', NOW), state: 'learning', dueAt: NOW - 1000 },
      { ...createNewCard('es-003', NOW), state: 'review', dueAt: NOW + DAY_MS },
    ])

    const dueLearning = await database.cards
      .where('[state+dueAt]')
      .between(['learning', 0], ['learning', NOW], false, false)
      .toArray()
    expect(dueLearning.map((card) => card.entryId)).toEqual(['es-002'])

    const dueReview = await database.cards
      .where('[state+dueAt]')
      .between(['review', 0], ['review', NOW], false, false)
      .toArray()
    expect(dueReview).toHaveLength(0)
  })
})

describe('评分事务', () => {
  async function seedSession(): Promise<void> {
    await database.cards.put({
      ...createNewCard('es-010', NOW),
      state: 'learning',
      dueAt: NOW - 1000,
      lapses: 1,
    })
    await database.sessions.add({
      id: 'session-1',
      startedAt: NOW,
      mode: 'review',
      queueEntryIds: ['es-010', 'es-011'],
      cursor: 0,
      gradeCounts: { again: 0, good: 0, easy: 0 },
      interrupted: false,
    })
  }

  it('评分在同一事务内完成：卡片更新 + ReviewLog 追加 + 会话游标与计数推进', async () => {
    await seedSession()
    const result = await studyService.grade('session-1', 'es-010', 2)

    const card = await database.cards.get('es-010')
    expect(card?.state).toBe('review')
    expect(card?.intervalDays).toBe(1) // learning 卡评 Good → 1 天
    expect(card?.reps).toBe(1)
    expect(card?.lastGrade).toBe(2)
    expect(result.nextDueAt).toBeGreaterThan(NOW)

    const logs = await database.reviewLogs.where('sessionId').equals('session-1').toArray()
    expect(logs).toHaveLength(1)
    expect(logs[0]?.grade).toBe(2)
    expect(logs[0]?.entryId).toBe('es-010')
    expect(logs[0]?.previousDueAt).toBe(NOW - 1000)

    const session = await database.sessions.get('session-1')
    expect(session?.cursor).toBe(1)
    expect(session?.gradeCounts.good).toBe(1)
  })

  it('游标防重：同一张卡不能在同一会话评分两次（PRD 6.6）', async () => {
    await seedSession()
    await studyService.grade('session-1', 'es-010', 2)
    await expect(studyService.grade('session-1', 'es-010', 3)).rejects.toThrow('游标')
    const logs = await database.reviewLogs.where('sessionId').equals('session-1').toArray()
    expect(logs).toHaveLength(1)
  })
})

describe('词包版本引导', () => {
  it('首次启动写入词包版本，不产生任何变更', async () => {
    const change = await bootstrapPack()
    expect(change).toBeNull()
    expect(await settingsService.getPackVersion()).toBe(getPack().version)
  })

  it('版本一致时重复启动不重复处理', async () => {
    await bootstrapPack()
    const change = await bootstrapPack()
    expect(change).toBeNull()
  })
})
