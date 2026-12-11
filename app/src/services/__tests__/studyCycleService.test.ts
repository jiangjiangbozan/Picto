// 学习会话的交错复现持久化与每日目标回归：
// - 中间阶段只保存周期状态，不写 SRS；
// - 一个词周期结束时 gradeCycle 只允许写一次 ReviewLog；
// - 修改每日新词目标后，新会话按新目标重新取新词。
import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { ensurePack } from '@/packs/environment-60'
import { createNewCard } from '@/core/srs'
import { database } from '@/db/database'
import { settingsService } from '@/services/settingsService'
import { studyService } from '@/services/studyService'

beforeEach(async () => {
  await ensurePack()
  await database.cards.clear()
  await database.sessions.clear()
  await database.reviewLogs.clear()
  await database.settings.clear()
  await settingsService.setActiveStudyBookId('ielts-zhenjing')
  await settingsService.setDailyNewGoal(3)
  await settingsService.setNewCardsPaused(false)
})

describe('gradeCycle', () => {
  it('中间阶段只保存进度，周期结束才写一条 ReviewLog，并拒绝重复评分', async () => {
    const bundle = await studyService.startSession('new')
    const entryId = bundle.session.queueEntryIds[0]!
    const states = bundle.session.cycleStates!
    const state = states.find((item) => item.entryId === entryId)!
    state.memoryGrade = 2
    state.plan = ['meaning', 'spelling']
    state.stageIndex = 1
    await studyService.saveCycleProgress(bundle.session.id, states, [entryId])

    expect(await database.reviewLogs.count()).toBe(0)
    expect((await database.sessions.get(bundle.session.id))?.cycleStates?.[0]).toMatchObject({
      memoryGrade: 2,
      stageIndex: 1,
    })

    state.stageIndex = 2
    state.completed = true
    await studyService.gradeCycle(bundle.session.id, entryId, 2, states, [])
    expect(await database.reviewLogs.count()).toBe(1)
    expect((await database.sessions.get(bundle.session.id))?.cursor).toBe(1)

    await expect(
      studyService.gradeCycle(bundle.session.id, entryId, 2, states, []),
    ).rejects.toThrow('已经结束过周期')
  })

  it('刷新恢复后保留每个词的阶段状态和轮转队列', async () => {
    const bundle = await studyService.startSession('new')
    const states = bundle.session.cycleStates!
    const [first, second] = bundle.session.queueEntryIds
    const firstState = states.find((item) => item.entryId === first)!
    firstState.memoryGrade = 2
    firstState.plan = ['form', 'meaning']
    firstState.stageIndex = 1
    const secondState = states.find((item) => item.entryId === second)!
    secondState.memoryGrade = 2
    secondState.plan = ['meaning']
    await studyService.saveCycleProgress(bundle.session.id, states, [second!, first!])

    const resumed = await studyService.resumeSession((await database.sessions.get(bundle.session.id))!)
    expect(resumed.session.cycleStates?.find((item) => item.entryId === first)).toMatchObject({
      stageIndex: 1,
      plan: ['form', 'meaning'],
    })
    expect(resumed.session.stageQueue).toEqual([second, first])
  })
})

describe('每日新词目标', () => {
  it('中途提高每日新词目标后恢复会话，会补入差额新词', async () => {
    const first = await studyService.startSession('new')
    expect(first.session.newEntryCount).toBe(3)
    await settingsService.setDailyNewGoal(5)
    const resumed = await studyService.resumeSession((await database.sessions.get(first.session.id))!)
    expect(resumed.session.queueEntryIds).toHaveLength(5)
    expect(resumed.session.newEntryCount).toBe(5)
  })

  it('完成一轮后提高目标，新会话会按新目标补入新词', async () => {
    const first = await studyService.startSession('new')
    expect(first.session.queueEntryIds).toHaveLength(3)
    const now = Date.now()
    await database.cards.bulkPut(
      first.session.queueEntryIds.map((entryId) => ({
        ...createNewCard(entryId, now, 'ielts-zhenjing'),
        state: 'learning' as const,
        dueAt: now,
        reps: 1,
      })),
    )
    await database.sessions.update(first.session.id, { endedAt: now })
    await settingsService.setDailyNewGoal(5)

    const second = await studyService.startSession('new')
    expect(second.session.queueEntryIds).toHaveLength(5)
  })
})
