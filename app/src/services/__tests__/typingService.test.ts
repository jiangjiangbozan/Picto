// 打字练习服务测试：日志写入、按模式统计、倒序列表。
// fake-indexeddb 提供真实 IndexedDB 运行时，Dexie 为真实依赖。
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { database } from '@/db/database'
import { typingService } from '@/services/typingService'

beforeEach(async () => {
  await database.typingLogs.clear()
})

afterEach(async () => {
  await database.typingLogs.clear()
})

const base = {
  wpm: 30,
  accuracy: 0.95,
  goalWpm: 30,
  durationMs: 60_000,
  totalChars: 150,
  errors: 3,
}

describe('typingService', () => {
  it('submitLog 写入并返回完整记录', async () => {
    const log = await typingService.submitLog({ ...base, mode: 'word', sourceId: '10' })
    expect(log.id).toBeTruthy()
    expect(log.mode).toBe('word')
    expect(log.createdAt).toBeGreaterThan(0)
    expect(await database.typingLogs.count()).toBe(1)
  })

  it('submitLog 接受 Proxy 包装的 errorCounts（展开成普通对象，避免 DataCloneError）', async () => {
    const proxy = new Proxy({ e: 2 }, {})
    const log = await typingService.submitLog({ ...base, mode: 'word', sourceId: '10', errorCounts: proxy })
    expect(log.errorCounts).toEqual({ e: 2 })
    const stored = await database.typingLogs.get(log.id)
    expect(stored?.errorCounts).toEqual({ e: 2 })
  })

  it('getTotals 汇总总数、最好与平均', async () => {
    await typingService.submitLog({ ...base, mode: 'word', sourceId: '10', wpm: 20, accuracy: 0.8 })
    await typingService.submitLog({ ...base, mode: 'word', sourceId: '10', wpm: 40, accuracy: 1 })
    await typingService.submitLog({ ...base, mode: 'article', sourceId: 'a-01', wpm: 60, accuracy: 0.9 })
    const totals = await typingService.getTotals()
    expect(totals.total).toBe(3)
    expect(totals.bestWpm).toBe(60)
    expect(totals.avgWpm).toBe(40)
    expect(totals.avgAccuracy).toBe(0.9)
  })

  it('getTotals 聚合全历史常错字符并排序', async () => {
    await typingService.submitLog({ ...base, mode: 'word', sourceId: '10', errorCounts: { e: 2, ' ': 1 } })
    await typingService.submitLog({ ...base, mode: 'word', sourceId: '11', errorCounts: { ' ': 3, a: 2 } })
    const totals = await typingService.getTotals()
    expect(totals.topErrors).toEqual([
      { char: ' ', count: 4 },
      { char: 'a', count: 2 },
      { char: 'e', count: 2 },
    ])
  })

  it('getTotals(mode) 只统计该模式', async () => {
    await typingService.submitLog({ ...base, mode: 'word', sourceId: '10', wpm: 20, accuracy: 0.8 })
    await typingService.submitLog({ ...base, mode: 'article', sourceId: 'a-01', wpm: 60, accuracy: 0.9 })
    const totals = await typingService.getTotals('word')
    expect(totals.total).toBe(1)
    expect(totals.bestWpm).toBe(20)
    expect(totals.avgWpm).toBe(20)
  })

  it('listRecent 按时间倒序返回最近记录', async () => {
    let nowMs = 1_000_000
    const spy = vi.spyOn(Date, 'now').mockImplementation(() => nowMs)
    try {
      await typingService.submitLog({ ...base, mode: 'word', sourceId: '10' })
      nowMs += 60_000
      const second = await typingService.submitLog({ ...base, mode: 'word', sourceId: '11', wpm: 35 })
      const recent = await typingService.listRecent(1)
      expect(recent).toHaveLength(1)
      expect(recent[0]?.id).toBe(second.id)
    } finally {
      spy.mockRestore()
    }
  })
})
