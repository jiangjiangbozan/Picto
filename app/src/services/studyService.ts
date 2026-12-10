// 学习服务：队列构建、会话生命周期（创建 / 恢复 / 放弃 / 结束）与评分事务。
// 评分必须在同一事务内完成：卡片更新 + ReviewLog 追加 + 会话游标与计数推进（PRD 6.2），
// 任何一步失败都整体回滚，不会出现“记了分但没更新到期时间”的半成品状态。
import { buildQueue } from '@/core/queue'
import { createNewCard, schedule } from '@/core/srs'
import { database } from '@/db/database'
import type { Card, Grade, ReviewLog, SessionMode, StudySession } from '@/models/learning'
import type { Entry } from '@/models/word-pack'
import { allEntries, findEntry } from '@/services/entryCatalog'
import { settingsService } from '@/services/settingsService'
import { startOfToday } from '@/utils/datetime'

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

/**
 * IndexedDB 不能克隆 Vue 响应式 Proxy（DataCloneError）。
 * 服务层收到会话对象后统一展开为纯数据结构，避免 UI 层传来的响应式对象写入失败。
 */
function snapshotSession(session: StudySession): StudySession {
  const base: StudySession = {
    id: session.id,
    startedAt: session.startedAt,
    mode: session.mode,
    queueEntryIds: [...session.queueEntryIds],
    cursor: session.cursor,
    gradeCounts: { ...session.gradeCounts },
    interrupted: session.interrupted,
  }
  return session.endedAt === undefined ? base : { ...base, endedAt: session.endedAt }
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

  /** 尚未建立卡片的词条（按词包顺序，词书词条排在词包之后），即可选的新词池。 */
  async getAvailableNewEntryIds(): Promise<string[]> {
    const cards = await database.cards.toArray()
    const activeEntryIds = new Set(
      cards.filter((card) => card.state !== 'suspended').map((card) => card.entryId),
    )
    return allEntries()
      .filter((entry) => !activeEntryIds.has(entry.id))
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

  /** 累计评分次数（统计页概览）。 */
  async getTotalReviewCount(): Promise<number> {
    return database.reviewLogs.count()
  },

  /** 已学词数：有至少一次评分记录的卡片数（统计页概览）。 */
  async getLearnedEntryCount(): Promise<number> {
    const cards = await database.cards.toArray()
    return cards.filter((card) => card.reps > 0).length
  },

  /**
   * 时间窗内首次进入学习的词数（备考计划、周概览共用）。
   * 判定口径：某词在窗口内的 reviewLogs 里出现，且窗口之前没有任何评分记录。
   * 不能只看「窗口内评过」，否则复习旧词会被算成新学词。
   */
  async getNewLearnedSince(start: number, end: number): Promise<number> {
    const logs = await database.reviewLogs.where('reviewedAt').between(start, end, true, true).toArray()
    if (logs.length === 0) return 0
    const entryIds = [...new Set(logs.map((log) => log.entryId))]
    const earlier = await database.reviewLogs
      .where('entryId')
      .anyOf(entryIds)
      .filter((log) => log.reviewedAt < start)
      .toArray()
    return entryIds.length - new Set(earlier.map((log) => log.entryId)).size
  },

  /** 今天首次进入学习的词数（getNewLearnedSince 的当日特例）。 */
  async getNewLearnedToday(now: number): Promise<number> {
    return this.getNewLearnedSince(startOfToday(now), now)
  },

  /** 时间窗内的评分次数（周概览用）。 */
  async getReviewCountBetween(start: number, end: number): Promise<number> {
    return database.reviewLogs.where('reviewedAt').between(start, end, true, true).count()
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
    return { session, entries: plan.entryIds.map((entryId) => findEntry(entryId)).filter(isEntry) }
  },

  /** 最近一次未结束的会话（刷新 / 重开后用于中断恢复提示）。 */
  async getOpenSession(): Promise<StudySession | undefined> {
    const openSessions = await database.sessions.filter((s) => s.endedAt === undefined).sortBy('startedAt')
    return openSessions[openSessions.length - 1]
  },

  async getSession(sessionId: string): Promise<StudySession | undefined> {
    return database.sessions.get(sessionId)
  },

  /** 继续上次学习：队列快照仍有效；词条失效（词包升级移除/词书删除）的从快照中剔除并对齐游标。 */
  async resumeSession(reactiveSession: StudySession): Promise<SessionBundle> {
    const session = snapshotSession(reactiveSession)
    const entries = session.queueEntryIds.map((entryId) => findEntry(entryId)).filter(isEntry)
    if (entries.length !== session.queueEntryIds.length) {
      session.queueEntryIds = entries.map((entry) => entry.id)
      session.cursor = Math.min(session.cursor, entries.length)
      await database.sessions.put(snapshotSession(session))
    }
    return { session: snapshotSession(session), entries }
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

  /** 某词条的复习历史（PRD 6.1「复习历史」P0）：按评分时间倒序。 */
  async getReviewLogsForEntry(entryId: string): Promise<ReviewLog[]> {
    const logs = await database.reviewLogs.where('entryId').equals(entryId).toArray()
    return logs.sort((left, right) => right.reviewedAt - left.reviewedAt)
  },

  /** 全局最近 N 条复习记录（统计页用），按评分时间倒序。 */
  async listRecentReviewLogs(limit: number): Promise<ReviewLog[]> {
    return database.reviewLogs.orderBy('reviewedAt').reverse().limit(limit).toArray()
  },

  /** 完整复习历史分页（PRD 6.1）：按评分时间倒序，offset/limit 语义与前端页码一致。 */
  async listReviewLogsPage(offset: number, limit: number): Promise<ReviewLog[]> {
    return database.reviewLogs.orderBy('reviewedAt').reverse().offset(offset).limit(limit).toArray()
  },

  /** 挂起卡片列表（PRD 5.3「孤立卡片」）：词条已失效的 entry 为 undefined。 */
  async listSuspendedCards(): Promise<Array<{ card: Card; entry: Entry | undefined }>> {
    const cards = await database.cards.where('state').equals('suspended').toArray()
    return cards
      .map((card) => ({ card, entry: findEntry(card.entryId) }))
      .sort((left, right) => left.card.updatedAt - right.card.updatedAt)
  },

  /** 已被卡片占用的词条 id 集合（一次全表扫描，供「重新关联」候选过滤，避免逐 id 查询）。 */
  async getOccupiedEntryIds(): Promise<Set<string>> {
    const cards = await database.cards.toArray()
    return new Set(cards.map((card) => card.entryId))
  },

  /** 删除挂起卡片（用户显式选择）；复习日志是历史事实，保留不动。 */
  async deleteSuspendedCard(entryId: string): Promise<void> {
    const card = await database.cards.get(entryId)
    if (!card) throw new Error(`卡片不存在：${entryId}`)
    if (card.state !== 'suspended') throw new Error('只能删除挂起状态的卡片')
    await database.cards.delete(entryId)
  },

  /**
   * 重新关联：把失效词条的挂起卡片指向用户选定的新词条。
   * SRS 成熟度属于旧词，不迁移——为新词条建一张新卡，旧卡删除（历史留在 reviewLogs）。
   */
  async reassociateSuspendedCard(oldEntryId: string, newEntryId: string): Promise<void> {
    if (!findEntry(newEntryId)) throw new Error(`目标词条不存在：${newEntryId}`)
    await database.transaction('rw', [database.cards], async () => {
      const old = await database.cards.get(oldEntryId)
      if (!old) throw new Error(`卡片不存在：${oldEntryId}`)
      if (old.state !== 'suspended') throw new Error('只能重新关联挂起状态的卡片')
      await database.cards.delete(oldEntryId)
      await database.cards.put(createNewCard(newEntryId, Date.now()))
    })
  },

  /** 恢复学习：词条仍存在而被挂起的卡片回到复习队列（保留间隔与难度历史），立即到期。 */
  async resumeSuspendedCard(entryId: string): Promise<void> {
    const card = await database.cards.get(entryId)
    if (!card) throw new Error(`卡片不存在：${entryId}`)
    if (card.state !== 'suspended') throw new Error('只能恢复挂起状态的卡片')
    const now = Date.now()
    await database.cards.update(entryId, { state: 'review', dueAt: now, updatedAt: now })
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
        await database.sessions.put(snapshotSession(session))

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
