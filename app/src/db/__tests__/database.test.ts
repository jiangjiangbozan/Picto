// Dexie schema 与评分事务的行为测试（PRD 6.2 / 10.3）。
// 用 fake-indexeddb 提供真实 IndexedDB 实现，验证索引命中、事务原子性与防重；
// 这不是 mock 边界冒充覆盖：Dexie 本身是真实依赖，仅替换底层 IndexedDB 运行时。
import 'fake-indexeddb/auto'
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import Dexie from 'dexie'
import { DAY_MS, createNewCard } from '@/core/srs'
import { database } from '@/db/database'
import { ensurePack, getPack } from '@/packs/environment-60'
import { bootstrapPack } from '@/services/packService'
import { settingsService } from '@/services/settingsService'
import { studyService } from '@/services/studyService'

const NOW = 1_700_000_000_000

// 词包按需加载（D44）：涉及词包查询的用例统一先加载词包（不碰 IndexedDB，与数据库夹具互不影响）。
beforeAll(() => ensurePack())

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

  it('稍后：游标位置的卡片移到队尾并持久化，单卡会话无操作', async () => {
    await seedSession()
    await studyService.postpone('session-1', 'es-010')
    const session = await database.sessions.get('session-1')
    expect(session?.queueEntryIds).toEqual(['es-011', 'es-010'])
    expect(session?.cursor).toBe(0)

    // 单卡会话：无意义，队列不变。
    await database.sessions.update('session-1', { queueEntryIds: ['es-010'] })
    await studyService.postpone('session-1', 'es-010')
    expect((await database.sessions.get('session-1'))?.queueEntryIds).toEqual(['es-010'])
  })
})

describe('挂起卡片人工处理（PRD 5.3 孤立卡片）', () => {
  // 词库替换后旧词条（es-*）已不存在，重新关联的目标必须取自当前词包，才能被服务端 getEntry 校验放行。
  let REAL_ENTRY_ID = ''
  beforeAll(() => {
    REAL_ENTRY_ID = getPack().entries[0]!.id
  })

  async function seedSuspended(): Promise<void> {
    await database.cards.put({ ...createNewCard('es-001', NOW), state: 'suspended' })
    await database.cards.put({ ...createNewCard('not-in-pack', NOW), state: 'suspended' })
  }

  it('重新关联：旧卡删除、为新词条建新卡，SRS 历史不迁移', async () => {
    await seedSuspended()
    await studyService.reassociateSuspendedCard('not-in-pack', REAL_ENTRY_ID)

    expect(await database.cards.get('not-in-pack')).toBeUndefined()
    const card = await database.cards.get(REAL_ENTRY_ID)
    expect(card?.state).toBe('new')
    expect(card?.reps).toBe(0)
    expect(card?.dueAt).toBe(0)
  })

  it('恢复学习：词条仍存在的挂起卡回到复习队列并立即到期', async () => {
    await seedSuspended()
    await studyService.resumeSuspendedCard('es-001')

    const card = await database.cards.get('es-001')
    expect(card?.state).toBe('review')
    expect(card?.dueAt).toBeGreaterThan(0)
  })

  it('删除：仅删卡片，复习日志保留；非挂起卡拒绝操作', async () => {
    await seedSuspended()
    await database.reviewLogs.add({
      id: 'log-1',
      entryId: 'not-in-pack',
      grade: 2,
      reviewedAt: NOW,
      previousDueAt: 0,
      nextDueAt: NOW,
      sessionId: 'session-1',
    })
    await studyService.deleteSuspendedCard('not-in-pack')

    expect(await database.cards.get('not-in-pack')).toBeUndefined()
    expect(await database.reviewLogs.count()).toBe(1)
    await database.cards.put(createNewCard('es-003', NOW))
    await expect(studyService.deleteSuspendedCard('es-003')).rejects.toThrow('挂起')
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

describe('数据库版本迁移（PRD 10.3）', () => {
  it('v1 旧数据升级到 v2 后原样保留，imageFeedback 表可用', async () => {
    await database.delete()
    // 用仅注册 v1 schema 的实例模拟“第 1 周老用户”的存量数据。
    const legacy = new Dexie('picto')
    legacy.version(1).stores({
      cards: 'entryId, state, dueAt, [state+dueAt], updatedAt',
      reviewLogs: 'id, entryId, reviewedAt, sessionId',
      notebook: 'id, entryId, createdAt',
      sessions: 'id, startedAt, endedAt',
      settings: 'key',
    })
    await legacy.open()
    await legacy.table('cards').put({
      ...createNewCard('es-001', NOW),
      state: 'learning',
      dueAt: NOW - 1000,
    })
    await legacy.table('settings').put({ key: 'dailyNewGoal', value: 8 })
    legacy.close()

    // 主实例同时注册 v1/v2，重开时按版本链迁移：旧表数据保留、新表生效。
    await database.open()
    const card = await database.cards.get('es-001')
    expect(card?.state).toBe('learning')
    expect(card?.dueAt).toBe(NOW - 1000)
    expect((await database.settings.get('dailyNewGoal'))?.value).toBe(8)

    await database.imageFeedback.add({
      id: 'fb-1',
      entryId: 'es-001',
      imageFile: 'g01-1.webp',
      rating: 'helpful',
      createdAt: NOW,
    })
    expect(await database.imageFeedback.count()).toBe(1)
  })

  it('v2 旧数据升级到 v3 后原样保留，dictationLogs 表可用', async () => {
    await database.delete()
    // 用仅注册 v2 schema 的实例模拟“第 2 周用户”的存量数据。
    const legacy = new Dexie('picto')
    legacy.version(1).stores({
      cards: 'entryId, state, dueAt, [state+dueAt], updatedAt',
      reviewLogs: 'id, entryId, reviewedAt, sessionId',
      notebook: 'id, entryId, createdAt',
      sessions: 'id, startedAt, endedAt',
      settings: 'key',
    })
    legacy.version(2).stores({
      cards: 'entryId, state, dueAt, [state+dueAt], updatedAt',
      reviewLogs: 'id, entryId, reviewedAt, sessionId',
      notebook: 'id, entryId, createdAt',
      sessions: 'id, startedAt, endedAt',
      settings: 'key',
      imageFeedback: 'id, entryId, createdAt',
    })
    await legacy.open()
    await legacy.table('cards').put(createNewCard('es-001', NOW))
    await legacy.table('imageFeedback').put({
      id: 'fb-1',
      entryId: 'es-001',
      imageFile: 'g01-1.webp',
      rating: 'helpful',
      createdAt: NOW,
    })
    legacy.close()

    await database.open()
    expect(await database.cards.get('es-001')).toBeDefined()
    expect(await database.imageFeedback.get('fb-1')).toBeDefined()

    await database.dictationLogs.add({
      id: 'dict-1',
      entryId: 'es-001',
      mode: 'word',
      policy: 'relaxed',
      answer: 'ecosystem',
      correct: true,
      createdAt: NOW,
    })
    expect(await database.dictationLogs.count()).toBe(1)
  })

  it('v3 旧数据升级到 v4 后原样保留，recallLogs 表可用且 [entryId+stage] 唯一', async () => {
    await database.delete()
    // 用仅注册到 v3 schema 的实例模拟“第 3/4 周用户”的存量数据。
    const legacy = new Dexie('picto')
    legacy.version(1).stores({
      cards: 'entryId, state, dueAt, [state+dueAt], updatedAt',
      reviewLogs: 'id, entryId, reviewedAt, sessionId',
      notebook: 'id, entryId, createdAt',
      sessions: 'id, startedAt, endedAt',
      settings: 'key',
    })
    legacy.version(2).stores({
      cards: 'entryId, state, dueAt, [state+dueAt], updatedAt',
      reviewLogs: 'id, entryId, reviewedAt, sessionId',
      notebook: 'id, entryId, createdAt',
      sessions: 'id, startedAt, endedAt',
      settings: 'key',
      imageFeedback: 'id, entryId, createdAt',
    })
    legacy.version(3).stores({
      cards: 'entryId, state, dueAt, [state+dueAt], updatedAt',
      reviewLogs: 'id, entryId, reviewedAt, sessionId',
      notebook: 'id, entryId, createdAt',
      sessions: 'id, startedAt, endedAt',
      settings: 'key',
      imageFeedback: 'id, entryId, createdAt',
      dictationLogs: 'id, entryId, createdAt',
    })
    await legacy.open()
    await legacy.table('cards').put(createNewCard('es-001', NOW))
    await legacy.table('dictationLogs').put({
      id: 'dict-1',
      entryId: 'es-001',
      mode: 'word',
      policy: 'relaxed',
      answer: 'ecosystem',
      correct: true,
      createdAt: NOW,
    })
    legacy.close()

    await database.open()
    expect(await database.cards.get('es-001')).toBeDefined()
    expect(await database.dictationLogs.get('dict-1')).toBeDefined()

    await database.recallLogs.add({
      id: 'recall-1',
      entryId: 'es-001',
      stage: '24h',
      recalled: true,
      firstReviewedAt: NOW,
      checkedAt: NOW,
    })
    expect(await database.recallLogs.count()).toBe(1)
    // [entryId+stage] 唯一：同词同阶段第二条被拒。
    await expect(
      database.recallLogs.add({
        id: 'recall-2',
        entryId: 'es-001',
        stage: '24h',
        recalled: false,
        firstReviewedAt: NOW,
        checkedAt: NOW,
      }),
    ).rejects.toThrow(Dexie.ConstraintError)
    expect(await database.recallLogs.count()).toBe(1)
  })

  it('v4 旧数据升级到 v5 后原样保留，wordReviews 与 typingLogs 表可用', async () => {
    await database.delete()
    // 用仅注册到 v4 schema 的实例模拟“第 5/6 周用户”的存量数据。
    const legacy = new Dexie('picto')
    legacy.version(1).stores({
      cards: 'entryId, state, dueAt, [state+dueAt], updatedAt',
      reviewLogs: 'id, entryId, reviewedAt, sessionId',
      notebook: 'id, entryId, createdAt',
      sessions: 'id, startedAt, endedAt',
      settings: 'key',
    })
    legacy.version(2).stores({
      cards: 'entryId, state, dueAt, [state+dueAt], updatedAt',
      reviewLogs: 'id, entryId, reviewedAt, sessionId',
      notebook: 'id, entryId, createdAt',
      sessions: 'id, startedAt, endedAt',
      settings: 'key',
      imageFeedback: 'id, entryId, createdAt',
    })
    legacy.version(3).stores({
      cards: 'entryId, state, dueAt, [state+dueAt], updatedAt',
      reviewLogs: 'id, entryId, reviewedAt, sessionId',
      notebook: 'id, entryId, createdAt',
      sessions: 'id, startedAt, endedAt',
      settings: 'key',
      imageFeedback: 'id, entryId, createdAt',
      dictationLogs: 'id, entryId, createdAt',
    })
    legacy.version(4).stores({
      cards: 'entryId, state, dueAt, [state+dueAt], updatedAt',
      reviewLogs: 'id, entryId, reviewedAt, sessionId',
      notebook: 'id, entryId, createdAt',
      sessions: 'id, startedAt, endedAt',
      settings: 'key',
      imageFeedback: 'id, entryId, createdAt',
      dictationLogs: 'id, entryId, createdAt',
      recallLogs: '&id, entryId, stage, &[entryId+stage], checkedAt',
    })
    await legacy.open()
    await legacy.table('cards').put(createNewCard('es-001', NOW))
    await legacy.table('recallLogs').put({
      id: 'recall-1',
      entryId: 'es-001',
      stage: '24h',
      recalled: true,
      firstReviewedAt: NOW,
      checkedAt: NOW,
    })
    legacy.close()

    await database.open()
    expect(await database.cards.get('es-001')).toBeDefined()
    expect(await database.recallLogs.get('recall-1')).toBeDefined()

    await database.wordReviews.put({
      entryId: 'ie-0001',
      status: 'accepted',
      reviewedAt: NOW,
    })
    expect(await database.wordReviews.count()).toBe(1)
    // wordReviews 主键 entryId：同词条决定覆盖旧值，不新增行。
    await database.wordReviews.put({
      entryId: 'ie-0001',
      status: 'rejected',
      note: '释义待改',
      reviewedAt: NOW,
    })
    expect(await database.wordReviews.count()).toBe(1)

    await database.typingLogs.add({
      id: 'typing-1',
      mode: 'word',
      sourceId: '10',
      wpm: 25,
      accuracy: 0.9,
      goalWpm: 30,
      durationMs: 60_000,
      totalChars: 120,
      errors: 5,
      createdAt: NOW,
    })
    expect(await database.typingLogs.count()).toBe(1)
  })

  it('v12 升级到 v13：按词条目录回填卡片词书，旧的混合书会话被中断', async () => {
    await database.delete()
    // 只声明 v13 迁移真正会碰到的四张表；其余表由 v13 schema 补齐。
    const legacy = new Dexie('picto')
    legacy.version(12).stores({
      cards: 'entryId, state, dueAt, [state+dueAt], updatedAt',
      reviewLogs: 'id, entryId, reviewedAt, sessionId',
      sessions: 'id, startedAt, endedAt',
      vocabEntries: '&id, bookId, lemma, [bookId+order], [bookId+lemma]',
    })
    await legacy.open()
    await legacy.table('vocabEntries').bulkPut([
      {
        id: 'book-a-word',
        bookId: 'book-a',
        order: 1,
        lemma: 'alpha',
        variants: [],
        pos: 'n.',
        meaningZh: '阿尔法',
        source: 'user',
        qualityStatus: 'accepted',
      },
      {
        id: 'book-b-word',
        bookId: 'book-b',
        order: 1,
        lemma: 'beta',
        variants: [],
        pos: 'n.',
        meaningZh: '贝塔',
        source: 'user',
        qualityStatus: 'accepted',
      },
    ])
    await legacy.table('cards').bulkPut([
      { ...createNewCard('book-a-word', NOW), state: 'review', reps: 3 },
      { ...createNewCard('book-b-word', NOW), state: 'review', reps: 2 },
    ])
    await legacy.table('sessions').bulkPut([
      {
        id: 'single-book-session',
        startedAt: NOW,
        mode: 'mixed',
        queueEntryIds: ['book-a-word'],
        cursor: 0,
        gradeCounts: { again: 0, good: 0, easy: 0 },
        interrupted: false,
      },
      {
        id: 'mixed-book-session',
        startedAt: NOW + 1,
        mode: 'mixed',
        queueEntryIds: ['book-a-word', 'book-b-word'],
        cursor: 0,
        gradeCounts: { again: 0, good: 0, easy: 0 },
        interrupted: false,
      },
    ])
    legacy.close()

    await database.open()
    expect(await database.cards.get('book-a-word')).toMatchObject({ bookId: 'book-a', reps: 3 })
    expect(await database.cards.get('book-b-word')).toMatchObject({ bookId: 'book-b', reps: 2 })
    expect(await database.sessions.get('single-book-session')).toMatchObject({ bookId: 'book-a' })
    expect((await database.sessions.get('mixed-book-session'))?.interrupted).toBe(true)
  })
})
