// 学习统计：新学词按「窗口内首次出现且窗口前没有任何评分」判定，避免复习旧词被算成新学。
import 'fake-indexeddb/auto'
import { reactive } from 'vue'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { database } from '@/db/database'
import type { ReviewLog, StudySession } from '@/models/learning'
import { ensurePack } from '@/packs/environment-60'
import { studyService } from '@/services/studyService'

function log(entryId: string, reviewedAt: number): ReviewLog {
  return {
    id: `${entryId}-${reviewedAt}`,
    entryId,
    grade: 2,
    reviewedAt,
    previousDueAt: reviewedAt - 1,
    nextDueAt: reviewedAt + 86_400_000,
    sessionId: 'session-test',
  }
}

beforeEach(async () => {
  await database.reviewLogs.clear()
  await database.sessions.clear()
})

afterEach(async () => {
  await database.reviewLogs.clear()
  await database.sessions.clear()
})

describe('getNewLearnedSince', () => {
  it('只统计窗口内首次出现、窗口前没有任何记录的词', async () => {
    await database.reviewLogs.bulkAdd([
      // A 在窗口前就学过，窗口内复习不算新学。
      log('A', 500),
      log('A', 1500),
      // B 第一次出现在窗口内，算新学。
      log('B', 2000),
      // C 第一次出现在窗口之后，不算。
      log('C', 6000),
    ])
    expect(await studyService.getNewLearnedSince(1000, 5000)).toBe(1)
  })

  it('窗口内没有记录时返回 0，不触发额外查询错误', async () => {
    expect(await studyService.getNewLearnedSince(1000, 5000)).toBe(0)
  })

  it('getNewLearnedToday 以今天零点为窗口起点', async () => {
    const now = Date.now()
    await database.reviewLogs.add(log('today-word', now - 1000))
    expect(await studyService.getNewLearnedToday(now)).toBe(1)
  })
})

describe('getReviewCountBetween', () => {
  it('按时间窗统计评分次数，包含端点', async () => {
    await database.reviewLogs.bulkAdd([log('A', 1000), log('B', 3000), log('C', 5000), log('D', 5001)])
    expect(await studyService.getReviewCountBetween(1000, 5000)).toBe(3)
  })
})

describe('resumeSession', () => {
  it('接受 Vue 响应式会话快照，不会因 Proxy 写入 IndexedDB 而失败', async () => {
    const session: StudySession = {
      id: 'resume-proxy-test',
      startedAt: 1000,
      mode: 'mixed',
      queueEntryIds: ['removed-entry'],
      cursor: 0,
      gradeCounts: { again: 0, good: 0, easy: 0 },
      interrupted: false,
    }
    await database.sessions.add(session)
    await ensurePack()

    const bundle = await studyService.resumeSession(reactive(session))

    expect(bundle.session.queueEntryIds).toEqual([])
    expect(await database.sessions.get(session.id)).toMatchObject({ queueEntryIds: [], cursor: 0 })
  })
})
