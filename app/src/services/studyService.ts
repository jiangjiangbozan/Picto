// 学习服务：队列构建、会话生命周期（创建 / 恢复 / 放弃 / 结束）与评分事务。
// 评分必须在同一事务内完成：卡片更新 + ReviewLog 追加 + 会话游标与计数推进（PRD 6.2），
// 任何一步失败都整体回滚，不会出现“记了分但没更新到期时间”的半成品状态。
import { buildQueue } from '@/core/queue'
import { createNewCard, schedule } from '@/core/srs'
import { database } from '@/db/database'
import type { Card, Grade, ReviewLog, SessionMode, StudySession } from '@/models/learning'
import type { Entry } from '@/models/word-pack'
import { getEntry, getPack } from '@/packs/environment-60'
import { settingsService } from '@/services/settingsService'

export interface DueCounts {
  learning: number
  review: number
}

/** 一次会话的队列快照与按队列顺序对齐的词条数据。 */
export interface SessionBundle {
  session: StudySession
  entries: Entry[]
}

export interface GradeResult {
  nextDueAt: number
}

/** 当前队列没有可学习的卡片（例如轻量模式下无到期卡）。 */
export class EmptyQueueError extends Error {
  constructor() {
    super('当前队列没有可学习的卡片')
    this.name = 'EmptyQueueError'
  }
}

export const studyService = {
  /** 到期的 learning / review 卡数量（dueAt > 0 且 <= now）。 */
  async getDueCounts(now: number): Promise<DueCounts> {
    const [learning, review] = await Promise.all([
      database.cards.where('[state+dueAt]').between(['learning', 0], ['learning', now], false, false).count(),
      database.cards.where('[state+dueAt]').between(['review', 0], ['review', now], false, false).count(),
    ])
    return { learning, review }
  },

  /** 尚未建立卡片的词条（按词包顺序），即可选的新词池。 */
  async getAvailableNewEntryIds(): Promise<string[]> {
    const cards = await database.cards.toArray()
    const activeEntryIds = new Set(
      cards.filter((card) => card.state !== 'suspended').map((card) => card.entryId),
    )
    return getPack()
      .entries.filter((entry) => !activeEntryIds.has(entry.id))
      .map((entry) => entry.id)
  },

  /** 未来会到期的卡（learning/review 且 dueAt > now），用于 7 日负载预览（PRD 6.4）。 */
  async getUpcomingDueCards(now: number): Promise<Array<{ entryId: string; dueAt: number }>> {
    const cards = await database.cards.where('state').anyOf('learning', 'review').toArray()
    return cards
      .filter((card) => card.dueAt > now)
      .map((card) => ({ entryId: card.entryId, dueAt: card.dueAt }))
  },

  /** 单个词条的卡片状态（词包浏览 / 详情页展示用）。 */
  async getCard(entryId: string): Promise<Card | undefined> {
    return database.cards.get(entryId)
  },

  /** 批量词条的卡片状态，键为 entryId（词包浏览页一次性取齐）。 */
  async getCardsByEntryIds(entryIds: string[]): Promise<Map<string, Card>> {
    const cards = await database.cards.bulkGet(entryIds)
    const result = new Map<string, Card>()
    entryIds.forEach((entryId, index) => {
      const card = cards[index]
      if (card) result.set(entryId, card)
    })
    return result
  },

  /** 按模式构建队列并创建新会话；无卡可学抛 EmptyQueueError。 */
  async startSession(mode: SessionMode): Promise<SessionBundle> {
    const now = Date.now()
    const [dueLearningEntryIds, dueReviewEntryIds, availableNewEntryIds, dailyNewGoal, newCardsPaused] =
      await Promise.all([
        queryDueEntryIds('learning', now),
        queryDueEntryIds('review', now),
        this.getAvailableNewEntryIds(),
        settingsService.getDailyNewGoal(),
        settingsService.getNewCardsPaused(),
      ])
    // 暂停新词（PRD 6.3）：到期卡不受影响，只清空新词池。
    const newEntryIds = newCardsPaused ? [] : availableNewEntryIds
    const plan = buildQueue({ dueLearningEntryIds, dueReviewEntryIds, newEntryIds, dailyNewGoal, mode })
    if (plan.entryIds.length === 0) throw new EmptyQueueError()

    // 新词首次入队时补建 Card 行（state=new），此后评分与调度才有落点。
    await ensureCardsExist(plan.entryIds, now)

    const session: StudySession = {
      id: crypto.randomUUID(),
      startedAt: now,
      mode,
      queueEntryIds: plan.entryIds,
      cursor: 0,
      gradeCounts: { again: 0, good: 0, easy: 0 },
      interrupted: false,
    }
    await database.sessions.add(session)
    return { session, entries: plan.entryIds.map((entryId) => getEntry(entryId)!).filter(isEntry) }
  },

  /** 最近一次未结束的会话（刷新 / 重开后用于中断恢复提示）。 */
  async getOpenSession(): Promise<StudySession | undefined> {
    const openSessions = await database.sessions.filter((s) => s.endedAt === undefined).sortBy('startedAt')
    return openSessions[openSessions.length - 1]
  },

  async getSession(sessionId: string): Promise<StudySession | undefined> {
    return database.sessions.get(sessionId)
  },

  /** 继续上次学习：队列快照仍有效；词包升级移除的词条从快照中剔除并对齐游标。 */
  async resumeSession(session: StudySession): Promise<SessionBundle> {
    const entries = session.queueEntryIds.map((entryId) => getEntry(entryId)).filter(isEntry)
    if (entries.length !== session.queueEntryIds.length) {
      session.queueEntryIds = entries.map((entry) => entry.id)
      session.cursor = Math.min(session.cursor, entries.length)
      await database.sessions.put(session)
    }
    return { session, entries }
  },

  /** 用户选择“重新开始”：旧会话标记为非正常结束，保留其复习日志。 */
  async abandonSession(sessionId: string): Promise<void> {
    await database.sessions.update(sessionId, { interrupted: true })
  },

  /** 正常结束一轮：写入 endedAt。 */
  async finishSession(sessionId: string): Promise<void> {
    await database.sessions.update(sessionId, { endedAt: Date.now() })
  },

  async getSessionReviewLogs(sessionId: string): Promise<ReviewLog[]> {
    return database.reviewLogs.where('sessionId').equals(sessionId).toArray()
  },

  /**
   * “稍后”：把会话游标位置的卡片移到队列末尾（PRD 4.3 线框）。
   * 队列快照随会话持久化，中断恢复后顺序仍然有效；单卡会话无意义，直接返回。
   */
  async postpone(sessionId: string, entryId: string): Promise<void> {
    const session = await database.sessions.get(sessionId)
    if (!session) throw new Error(`会话不存在：${sessionId}`)
    if (session.endedAt !== undefined) throw new Error('会话已结束，不能调整队列')
    if (session.queueEntryIds[session.cursor] !== entryId) {
      throw new Error('卡片不在会话游标位置，拒绝调整')
    }
    if (session.queueEntryIds.length <= 1) return

    const reordered = [...session.queueEntryIds]
    reordered.splice(session.cursor, 1)
    reordered.push(entryId)
    await database.sessions.update(sessionId, { queueEntryIds: reordered })
  },

  /**
   * 对会话游标位置的卡片评分。三处写入在同一事务内完成：
   * 卡片调度结果、ReviewLog 追加、会话游标与评分计数推进。
   * 游标校验即防重（PRD 6.6）：同一张卡不可能被同一会话评分两次。
   */
  async grade(sessionId: string, entryId: string, grade: Grade): Promise<GradeResult> {
    return database.transaction(
      'rw',
      [database.cards, database.reviewLogs, database.sessions],
      async () => {
        const [card, session] = await Promise.all([
          database.cards.get(entryId),
          database.sessions.get(sessionId),
        ])
        if (!card) throw new Error(`卡片不存在：${entryId}`)
        if (!session) throw new Error(`会话不存在：${sessionId}`)
        if (session.endedAt !== undefined) throw new Error('会话已结束，不能继续评分')
        if (session.queueEntryIds[session.cursor] !== entryId) {
          throw new Error('卡片不在会话游标位置，拒绝重复评分')
        }

        const now = Date.now()
        const scheduled = schedule(card, grade, now)
        await database.cards.put(scheduled.card)
        await database.reviewLogs.add({
          id: crypto.randomUUID(),
          entryId,
          grade,
          reviewedAt: now,
          previousDueAt: card.dueAt,
          nextDueAt: scheduled.nextDueAt,
          sessionId,
        })

        const gradeKey = grade === 1 ? 'again' : grade === 2 ? 'good' : 'easy'
        session.cursor += 1
        session.gradeCounts[gradeKey] += 1
        await database.sessions.put(session)

        return { nextDueAt: scheduled.nextDueAt }
      },
    )
  },
}

async function queryDueEntryIds(state: 'learning' | 'review', now: number): Promise<string[]> {
  return database.cards
    .where('[state+dueAt]')
    .between([state, 0], [state, now], false, false)
    .sortBy('dueAt')
    .then((cards) => cards.map((card) => card.entryId))
}

async function ensureCardsExist(entryIds: string[], now: number): Promise<void> {
  const existing = await database.cards.bulkGet(entryIds)
  const missing = entryIds.filter((entryId, index) => existing[index] === undefined)
  if (missing.length === 0) return
  await database.cards.bulkPut(missing.map((entryId) => createNewCard(entryId, now)))
}

function isEntry(entry: Entry | undefined): entry is Entry {
  return entry !== undefined
}
