// 备份导出/校验/恢复/清空的往返测试（PRD 9.2）。
// fake-indexeddb 提供真实 IndexedDB 运行时，Dexie 为真实依赖。
import 'fake-indexeddb/auto'
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { createNewCard } from '@/core/srs'
import { database } from '@/db/database'
import { ensurePack } from '@/packs/environment-60'
import { backupService, BACKUP_TABLE_COUNT, CURRENT_SCHEMA_VERSION } from '@/services/backupService'

const NOW = 1_700_000_000_000

// 词包按需加载（D44）：导出会读取词包版本号，用例前先加载词包（不碰 IndexedDB）。
beforeAll(() => ensurePack())

beforeEach(async () => {
  await database.delete()
  await database.open()
})

afterEach(async () => {
  await database.delete()
})

async function seed(): Promise<void> {
  await database.cards.put(createNewCard('es-001', NOW))
  await database.cards.put({ ...createNewCard('es-002', NOW), state: 'review', dueAt: NOW + 1000 })
  await database.sessions.add({
    id: 'session-1',
    startedAt: NOW,
    endedAt: NOW + 60_000,
    mode: 'review',
    queueEntryIds: ['es-001'],
    cursor: 1,
    gradeCounts: { again: 0, good: 1, easy: 0 },
    interrupted: false,
  })
  await database.settings.put({ key: 'dailyNewGoal', value: 15 })
  await database.dictationLogs.add({
    id: 'dict-1',
    entryId: 'es-001',
    mode: 'word',
    policy: 'relaxed',
    answer: 'ecosystem',
    correct: true,
    createdAt: NOW,
  })
  await database.recallLogs.add({
    id: 'recall-1',
    entryId: 'es-001',
    stage: '24h',
    recalled: true,
    firstReviewedAt: NOW - 24 * 3_600_000,
    checkedAt: NOW,
  })
}

describe('备份导出', () => {
  it('导出包含全部非媒体表、schema 版本与导出时间戳', async () => {
    await seed()
    const payload = await backupService.exportAll()
    expect(payload.format).toBe('picto-backup')
    expect(payload.schemaVersion).toBe(CURRENT_SCHEMA_VERSION)
    expect(payload.exportedAt).toBeGreaterThan(0)
    expect(Object.keys(payload.data)).toHaveLength(BACKUP_TABLE_COUNT)
    expect(payload.data.cards).toHaveLength(2)
    expect(payload.data.sessions).toHaveLength(1)
    expect(payload.data.settings).toHaveLength(1)
    expect(payload.data.dictationLogs).toHaveLength(1)
    expect(payload.data.recallLogs).toHaveLength(1)
    expect(payload.data.reviewLogs).toHaveLength(0)
    expect(payload.data.notebook).toHaveLength(0)
    expect(payload.data.imageFeedback).toHaveLength(0)
  })
})

describe('导入校验', () => {
  it('拒绝 format 不符的文件', () => {
    expect(() => backupService.validateBackup({ format: 'other' })).toThrow('不是 Picto 备份文件')
  })

  it('拒绝高于当前版本的备份', () => {
    const payload = { format: 'picto-backup', schemaVersion: CURRENT_SCHEMA_VERSION + 1 }
    expect(() => backupService.validateBackup(payload)).toThrow('更高版本')
  })

  it('拒绝重复 ID 的数据', () => {
    const payload = {
      format: 'picto-backup',
      schemaVersion: 2,
      data: {
        cards: [
          { ...createNewCard('es-001', NOW), entryId: 'dup' },
          { ...createNewCard('es-002', NOW), entryId: 'dup' },
        ],
        reviewLogs: [],
        notebook: [],
        sessions: [],
        settings: [],
        imageFeedback: [],
      },
    }
    expect(() => backupService.validateBackup(payload)).toThrow('重复 ID')
  })

  it('拒绝缺少数据表的文件', () => {
    const payload = { format: 'picto-backup', schemaVersion: 2, data: { cards: [] } }
    expect(() => backupService.validateBackup(payload)).toThrow('缺少数据表')
  })

  it('≤v2 的旧备份缺少 dictationLogs 仍可导入，按空表处理', async () => {
    await seed()
    const payload = await backupService.exportAll()
    const legacyPayload = {
      format: payload.format,
      schemaVersion: 2,
      exportedAt: payload.exportedAt,
      packVersion: payload.packVersion,
      data: { ...payload.data, dictationLogs: undefined, recallLogs: undefined },
    }
    const validated = backupService.validateBackup(legacyPayload)
    expect(validated.data.dictationLogs).toEqual([])
    expect(validated.data.recallLogs).toEqual([])

    const result = await backupService.restoreAll(validated)
    // 合并语义：旧备份不含这两张表 = 不触碰本地记录，保留原样。
    expect(result.tables.dictationLogs).toEqual({ added: 0, updated: 0, skipped: 0 })
    expect(result.tables.recallLogs).toEqual({ added: 0, updated: 0, skipped: 0 })
    expect(await database.dictationLogs.count()).toBe(1)
    expect(await database.recallLogs.count()).toBe(1)
    expect(await database.cards.count()).toBe(2)
  })
})

describe('恢复与清空（PRD 9.2 冲突按更新时间处理）', () => {
  it('全新导入全部为新增；本地多余记录保留（合并而非清空覆盖）', async () => {
    await seed()
    const payload = await backupService.exportAll()
    await database.cards.put(createNewCard('es-003', NOW))

    const result = await backupService.restoreAll(payload)
    expect(result.tables.cards).toEqual({ added: 0, updated: 0, skipped: 2 })
    const cards = await database.cards.toArray()
    expect(cards.map((card) => card.entryId).sort()).toEqual(['es-001', 'es-002', 'es-003'])
  })

  it('卡片冲突按更新时间：导入较新则覆盖，较旧或持平保留本地', async () => {
    await seed()
    const payload = await backupService.exportAll()
    // 备份中 es-001 较新（updatedAt +1）→ 覆盖本地；es-002 较旧 → 跳过。
    payload.data.cards = payload.data.cards.map((card) =>
      card.entryId === 'es-001'
        ? { ...card, updatedAt: card.updatedAt + 1, intervalDays: 7 }
        : { ...card, updatedAt: card.updatedAt - 1, intervalDays: 99 },
    )
    const result = await backupService.restoreAll(payload)
    expect(result.tables.cards).toEqual({ added: 0, updated: 1, skipped: 1 })
    expect((await database.cards.get('es-001'))?.intervalDays).toBe(7)
    expect((await database.cards.get('es-002'))?.intervalDays).toBe(0)
  })

  it('只追加日志（reviewLogs 等）同 ID 冲突按时间比较，持平跳过', async () => {
    await database.reviewLogs.add({
      id: 'log-1',
      entryId: 'es-001',
      grade: 2,
      reviewedAt: NOW,
      previousDueAt: 0,
      nextDueAt: NOW,
      sessionId: 'session-1',
    })
    const payload = await backupService.exportAll()
    const result = await backupService.restoreAll(payload)
    expect(result.tables.reviewLogs).toEqual({ added: 0, updated: 0, skipped: 1 })
    expect(await database.reviewLogs.count()).toBe(1)
  })

  it('settings 无时间字段：冲突以导入值覆盖（恢复意图）', async () => {
    await seed()
    const payload = await backupService.exportAll()
    payload.data.settings = [{ key: 'dailyNewGoal', value: 25 }]
    const result = await backupService.restoreAll(payload)
    expect(result.tables.settings).toEqual({ added: 0, updated: 1, skipped: 0 })
    expect(await database.settings.get('dailyNewGoal')).toEqual({ key: 'dailyNewGoal', value: 25 })
  })

  it('恢复后按当前词包校验引用，失效卡片被挂起', async () => {
    await seed()
    const payload = await backupService.exportAll()
    const orphan = { ...createNewCard('not-in-pack', NOW), state: 'learning' as const, dueAt: NOW }
    payload.data.cards.push(orphan)

    const result = await backupService.restoreAll(payload)
    expect(result.suspendedEntryIds).toContain('not-in-pack')
    const restored = await database.cards.get('not-in-pack')
    expect(restored?.state).toBe('suspended')
  })

  it('清空后各表为空', async () => {
    await seed()
    await backupService.clearAll()
    const counts = await Promise.all([
      database.cards.count(),
      database.sessions.count(),
      database.settings.count(),
      database.imageFeedback.count(),
    ])
    expect(counts).toEqual([0, 0, 0, 0])
  })
})
