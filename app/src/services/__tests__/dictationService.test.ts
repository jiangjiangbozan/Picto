// 听写存储与服务测试：dictationLogs 只追加、独立于 SRS；统计正确率与按词聚合。
// fake-indexeddb 提供真实 IndexedDB 运行时，Dexie 为真实依赖。
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { database } from '@/db/database'
import { dictationService } from '@/services/dictationService'

beforeEach(async () => {
  await database.delete()
  await database.open()
})

afterEach(async () => {
  await database.delete()
})

describe('听写作答记录', () => {
  it('追加记录且不影响卡片与 SRS 状态', async () => {
    await dictationService.submitAnswer({
      entryId: 'es-001',
      mode: 'word',
      policy: 'relaxed',
      answer: 'ecosystem',
      correct: true,
    })
    const logs = await database.dictationLogs.toArray()
    expect(logs).toHaveLength(1)
    expect(logs[0]).toMatchObject({ entryId: 'es-001', mode: 'word', policy: 'relaxed', correct: true })
    // 听写不写卡片：卡片表保持为空。
    expect(await database.cards.count()).toBe(0)
  })
})

describe('听写统计', () => {
  it('累计正确率与按词统计正确', async () => {
    const answers = [
      { entryId: 'es-001', correct: true },
      { entryId: 'es-001', correct: false },
      { entryId: 'es-002', correct: true },
    ]
    for (const item of answers) {
      await dictationService.submitAnswer({
        entryId: item.entryId,
        mode: 'context',
        policy: 'strict',
        answer: 'x',
        correct: item.correct,
      })
    }
    const overall = await dictationService.getOverallStats()
    expect(overall.total).toBe(3)
    expect(overall.correct).toBe(2)
    expect(overall.accuracy).toBeCloseTo(2 / 3)

    const perEntry = await dictationService.getEntryStats()
    expect(perEntry.get('es-001')).toMatchObject({ total: 2, correct: 1 })
    expect(perEntry.get('es-002')).toMatchObject({ total: 1, correct: 1, accuracy: 1 })
  })

  it('无记录时正确率为 0 而非 NaN', async () => {
    const overall = await dictationService.getOverallStats()
    expect(overall).toEqual({ total: 0, correct: 0, accuracy: 0 })
  })
})
