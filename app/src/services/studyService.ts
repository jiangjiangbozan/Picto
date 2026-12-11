// 学习服务：队列构建、会话生命周期（创建 / 恢复 / 放弃 / 结束）与评分事务。
// 评分必须在同一事务内完成：卡片更新 + ReviewLog 追加 + 会话游标与计数推进（PRD 6.2），
// 任何一步失败都整体回滚，不会出现“记了分但没更新到期时间”的半成品状态。
import { buildQueue } from '@/core/queue'
import { createNewCard, schedule } from '@/core/srs'
import { createCycleState, stageOfCycle } from '@/core/studyPresentation'
import { database } from '@/db/database'
import type {
  Card,
  Grade,
  ReviewLog,
  SessionMode,
  StudyCycleState,
  StudySession,
} from '@/models/learning'
import type { Entry } from '@/models/word-pack'
import { allEntries, findEntry } from '@/services/entryCatalog'
import { bookIdOfEntry, resolveActiveBookId } from '@/services/studyPlanService'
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
  const withBook: StudySession =
    session.bookId === undefined ? base : { ...base, bookId: session.bookId }
  const withEnd: StudySession =
    session.endedAt === undefined ? withBook : { ...withBook, endedAt: session.endedAt }
  return {
    ...withEnd,
    ...(session.newEntryCount === undefined ? {} : { newEntryCount: session.newEntryCount }),
    ...(session.cycleStates === undefined
      ? {}
      : { cycleStates: session.cycleStates.map(snapshotCycleState) }),
    ...(session.stageQueue === undefined ? {} : { stageQueue: [...session.stageQueue] }),
    ...(session.completedEntryIds === undefined
      ? {}
      : { completedEntryIds: [...session.completedEntryIds] }),
  }
}

function snapshotCycleState(state: StudyCycleState): StudyCycleState {
  return {
    entryId: state.entryId,
    plan: [...state.plan],
    stageIndex: state.stageIndex,
    completed: state.completed,
    failed: state.failed,
    ...(state.memoryGrade === undefined ? {} : { memoryGrade: state.memoryGrade }),
  }
}

/** 当前队列没有可学习的卡片（例如轻量模式下无到期卡）。 */
export class EmptyQueueError extends Error {
  constructor() {
    super('当前队列没有可学习的卡片')
    this.name = 'EmptyQueueError'
  }
}

export const studyService = {
  /** 到期的 learning / review 卡数量；传 bookId 时只看当前学习词书。 */
  async getDueCounts(now: number, bookId?: string): Promise<DueCounts> {
    const [learning, review] = await Promise.all([
      queryDueCount('learning', now, bookId),
      queryDueCount('review', now, bookId),
    ])
    return { learning, review }
  },

  /**
   * 尚未进入学习的词条（按词包顺序，词书词条排在词包之后）。
   * state=new 的卡片不算“已在学”：它们可能是上一轮会话被放弃时预建的占位卡，
   * 若把它们当成活跃卡排除，用户改计划/重新开始后会永远看不到这些词。
   */
  async getAvailableNewEntryIds(bookId?: string): Promise<string[]> {
    const cards = await database.cards.toArray()
    const activeEntryIds = new Set(
      cards
        .filter((card) => card.state !== 'suspended' && card.state !== 'new')
        .map((card) => card.entryId),
    )
    return allEntries()
      .filter((entry) => !activeEntryIds.has(entry.id))
      .filter((entry) => bookId === undefined || bookIdOfEntry(entry) === bookId)
      .map((entry) => entry.id)
  },

  /** 未来会到期的卡（learning/review 且 dueAt > now），用于 7 日负载预览（PRD 6.4）。 */
  async getUpcomingDueCards(now: number, bookId?: string): Promise<Array<{ entryId: string; dueAt: number }>> {
    const cards = await database.cards.where('state').anyOf('learning', 'review').toArray()
    return cards
      .filter((card) => card.dueAt > now)
      .filter((card) => bookId === undefined || card.bookId === bookId)
      .map((card) => ({ entryId: card.entryId, dueAt: card.dueAt }))
  },

  /** 单个词条的卡片状态（词包浏览 / 详情页展示用）。 */
  async getCard(entryId: string): Promise<Card | undefined> {
    return database.cards.get(entryId)
  },

  /** 累计评分次数（统计页概览）；传 bookId 时只统计该词书。 */
  async getTotalReviewCount(bookId?: string): Promise<number> {
    if (bookId === undefined) return database.reviewLogs.count()
    const logs = await database.reviewLogs.toArray()
    return logs.filter((log) => reviewLogBookId(log) === bookId).length
  },

  /** 已学词数：有至少一次评分记录的卡片数（统计页概览）；传 bookId 时只统计该词书。 */
  async getLearnedEntryCount(bookId?: string): Promise<number> {
    const cards = await database.cards.toArray()
    return cards
      .filter((card) => card.reps > 0)
      .filter((card) => bookId === undefined || card.bookId === bookId)
      .length
  },

  /**
   * 时间窗内首次进入学习的词数（备考计划、周概览共用）。
   * 判定口径：某词在窗口内的 reviewLogs 里出现，且窗口之前没有任何评分记录。
   * 不能只看「窗口内评过」，否则复习旧词会被算成新学词。
   */
  async getNewLearnedSince(start: number, end: number, bookId?: string): Promise<number> {
    const logs = (await database.reviewLogs.where('reviewedAt').between(start, end, true, true).toArray())
      .filter((log) => bookId === undefined || reviewLogBookId(log) === bookId)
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
  async getNewLearnedToday(now: number, bookId?: string): Promise<number> {
    return this.getNewLearnedSince(startOfToday(now), now, bookId)
  },

  /** 时间窗内的评分次数（周概览用）；传 bookId 时只统计该词书。 */
  async getReviewCountBetween(start: number, end: number, bookId?: string): Promise<number> {
    const logs = await database.reviewLogs.where('reviewedAt').between(start, end, true, true).toArray()
    return logs.filter((log) => bookId === undefined || reviewLogBookId(log) === bookId).length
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
    const bookId = await resolveActiveBookId()
    const [dueLearningEntryIds, dueReviewEntryIds, availableNewEntryIds, dailyNewGoal, newCardsPaused] =
      await Promise.all([
        queryDueEntryIds('learning', now, bookId),
        queryDueEntryIds('review', now, bookId),
        this.getAvailableNewEntryIds(bookId),
        settingsService.getDailyNewGoal(),
        settingsService.getNewCardsPaused(),
      ])
    // 暂停新词（PRD 6.3）：到期卡不受影响，只清空新词池。
    const newEntryIds = newCardsPaused ? [] : availableNewEntryIds
    const plan = buildQueue({ dueLearningEntryIds, dueReviewEntryIds, newEntryIds, dailyNewGoal, mode })
    if (plan.entryIds.length === 0) throw new EmptyQueueError()

    // 新词首次入队时补建 Card 行（state=new），此后评分与调度才有落点。
    await ensureCardsExist(plan.entryIds, now, bookId)

    const session: StudySession = {
      id: crypto.randomUUID(),
      startedAt: now,
      mode,
      bookId,
      queueEntryIds: plan.entryIds,
      cursor: 0,
      gradeCounts: { again: 0, good: 0, easy: 0 },
      newEntryCount: plan.newCount,
      cycleStates: plan.entryIds.map(createCycleState),
      stageQueue: [],
      completedEntryIds: [],
      interrupted: false,
    }
    await database.sessions.add(session)
    return { session, entries: plan.entryIds.map((entryId) => findEntry(entryId)).filter(isEntry) }
  },

  /** 当前词书最近一次未结束的会话；切换词书后不会误续另一本文的会话。 */
  async getOpenSession(bookId?: string): Promise<StudySession | undefined> {
    const activeBookId = bookId ?? (await resolveActiveBookId())
    const openSessions = await database.sessions
      .filter(
        (session) =>
          session.endedAt === undefined && !session.interrupted && session.bookId === activeBookId,
      )
      .sortBy('startedAt')
    const latest = openSessions[openSessions.length - 1]
    if (!latest) return undefined
    const completed = latest.cycleStates
      ? latest.cycleStates.filter((state) => state.completed).length
      : latest.cursor
    // 队列已全部完成但 endedAt 没写入（旧版本/异常关闭）时自动收尾，
    // 否则首页会一直提示“继续上次学习”，用户改每日目标后也进不了新词。
    if (completed >= latest.queueEntryIds.length) {
      await this.finishSession(latest.id)
      return undefined
    }
    return latest
  },

  async getSession(sessionId: string): Promise<StudySession | undefined> {
    return database.sessions.get(sessionId)
  },

  /** 继续上次学习：队列快照仍有效；词条失效（词包升级移除/词书删除）的从快照中剔除并对齐游标。 */
  async resumeSession(reactiveSession: StudySession): Promise<SessionBundle> {
    const session = snapshotSession(reactiveSession)
    if (session.bookId !== undefined) {
      const activeBookId = await resolveActiveBookId()
      if (session.bookId !== activeBookId) {
        throw new Error('该会话属于另一本词书，请先切回对应词书再继续')
      }
    }
    const entries = session.queueEntryIds.map((entryId) => findEntry(entryId)).filter(isEntry)
    const queueEntryIds = entries.map((entry) => entry.id)
    const queueChanged = entries.length !== session.queueEntryIds.length
    session.queueEntryIds = queueEntryIds
    session.cycleStates = reconcileCycleStates(session, queueEntryIds)
    session.stageQueue = reconcileStageQueue(session.stageQueue, session.cycleStates)
    session.completedEntryIds = session.cycleStates
      .filter((state) => state.completed)
      .map((state) => state.entryId)
    session.cursor = session.completedEntryIds.length

    // 用户可能在学习中途把“每日新词目标”调高。恢复会话时补入差额，
    // 否则用户会一直停在旧队列里，误以为新目标没有生效。
    const toppedUp = await this.topUpNewEntries(session)
    if (queueChanged || toppedUp || reactiveSession.cycleStates === undefined) {
      await database.sessions.put(snapshotSession(session))
    }
    const currentEntries = session.queueEntryIds.map((entryId) => findEntry(entryId)).filter(isEntry)
    return { session: snapshotSession(session), entries: currentEntries }
  },

  /**
   * 给已存在的会话补入新增的新词目标差额；只处理 new/mixed 会话，
   * 且不会重复加入已在队列中的词。返回是否实际追加。
   */
  async topUpNewEntries(session: StudySession): Promise<boolean> {
    if (session.mode !== 'new' && session.mode !== 'mixed') return false
    if (session.newEntryCount === undefined) return false
    if (session.bookId === undefined) return false
    const [goal, paused] = await Promise.all([
      settingsService.getDailyNewGoal(),
      settingsService.getNewCardsPaused(),
    ])
    const missing = goal - session.newEntryCount
    if (paused || missing <= 0) return false
    const queued = new Set(session.queueEntryIds)
    const candidates = (await this.getAvailableNewEntryIds(session.bookId))
      .filter((entryId) => !queued.has(entryId))
      .slice(0, missing)
    if (candidates.length === 0) return false
    await ensureCardsExist(candidates, Date.now(), session.bookId)
    session.queueEntryIds = [...session.queueEntryIds, ...candidates]
    session.cycleStates = [
      ...(session.cycleStates ?? []),
      ...candidates.map(createCycleState),
    ]
    session.newEntryCount += candidates.length
    return true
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

  /** 当前词书最近 N 条复习记录（统计页用），按评分时间倒序；旧记录按词条目录回查词书。 */
  async listRecentReviewLogs(limit: number, bookId?: string): Promise<ReviewLog[]> {
    const logs = await database.reviewLogs.orderBy('reviewedAt').reverse().limit(limit).toArray()
    if (bookId === undefined) return logs
    return logs.filter((log) => reviewLogBookId(log) === bookId)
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
    const newEntry = findEntry(newEntryId)
    if (!newEntry) throw new Error(`目标词条不存在：${newEntryId}`)
    await database.transaction('rw', [database.cards], async () => {
      const old = await database.cards.get(oldEntryId)
      if (!old) throw new Error(`卡片不存在：${oldEntryId}`)
      if (old.state !== 'suspended') throw new Error('只能重新关联挂起状态的卡片')
      await database.cards.delete(oldEntryId)
      await database.cards.put(createNewCard(newEntryId, Date.now(), bookIdOfEntry(newEntry)))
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
   * “稍后”：把当前记忆卡移到队列末尾（快照同步持久化），学习页游标不变。
   * 交错复现后 cursor 不再是队列下标，因此以 cycleStates 判断当前词是否仍处于记忆阶段。
   * 单卡会话无意义，直接返回。
   */
  async postpone(sessionId: string, entryId: string): Promise<void> {
    const session = await database.sessions.get(sessionId)
    if (!session) throw new Error(`会话不存在：${sessionId}`)
    if (session.endedAt !== undefined) throw new Error('会话已结束，不能调整队列')
    const states = reconcileCycleStates(session, session.queueEntryIds)
    const state = states.find((item) => item.entryId === entryId)
    if (!state || state.completed || state.memoryGrade !== undefined) {
      throw new Error('只有尚未评分的记忆卡可以稍后')
    }
    if (session.queueEntryIds.length <= 1) return

    const reordered = session.queueEntryIds.filter((id) => id !== entryId)
    reordered.push(entryId)
    const reorderedStates = reordered
      .map((id) => states.find((item) => item.entryId === id))
      .filter((item): item is StudyCycleState => item !== undefined)
    await database.sessions.update(sessionId, {
      queueEntryIds: reordered,
      cycleStates: reorderedStates.map(snapshotCycleState),
    })
  },

  /**
   * 持久化中间复现进度：记忆评分、跨词轮转队列和阶段推进都必须落库，
   * 否则刷新后无法知道某个词已经完成到哪一遍，可能重复出题或重复写 SRS。
   * 这里不写卡片与复习日志；SRS 只由 gradeCycle 在周期结束时写一次。
   */
  async saveCycleProgress(
    sessionId: string,
    cycleStates: StudyCycleState[],
    stageQueue: string[],
  ): Promise<void> {
    const session = await database.sessions.get(sessionId)
    if (!session) throw new Error(`会话不存在：${sessionId}`)
    if (session.endedAt !== undefined) throw new Error('会话已结束，不能继续记录进度')
    const completedEntryIds = cycleStates
      .filter((state) => state.completed)
      .map((state) => state.entryId)
    await database.sessions.update(sessionId, {
      cycleStates: cycleStates.map(snapshotCycleState),
      stageQueue: [...stageQueue],
      completedEntryIds,
      cursor: completedEntryIds.length,
    })
  },

  /**
   * 一个单词周期结束时的唯一 SRS 写入入口。
   * 与旧 grade 的区别：不要求 entryId 位于 queueEntryIds[cursor]，因为复现是跨词交错的；
   * 防重改为 completedEntryIds，且同一事务内完成卡片调度、日志追加和周期状态归档。
   */
  async gradeCycle(
    sessionId: string,
    entryId: string,
    grade: Grade,
    cycleStates: StudyCycleState[],
    stageQueue: string[],
  ): Promise<GradeResult> {
    const policy = await settingsService.getSrsPolicy()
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
        if (!session.queueEntryIds.includes(entryId)) {
          throw new Error('词条不在本次会话队列中，拒绝评分')
        }
        const completedEntryIds = session.completedEntryIds ?? []
        if (completedEntryIds.includes(entryId)) {
          throw new Error('该词条本会话已经结束过周期，拒绝重复评分')
        }
        if (session.bookId !== undefined && card.bookId !== session.bookId) {
          throw new Error('卡片不属于当前学习词书，拒绝混学评分')
        }

        const now = Date.now()
        const scheduled = schedule(card, grade, now, policy)
        await database.cards.put(scheduled.card)
        await database.reviewLogs.add({
          id: crypto.randomUUID(),
          entryId,
          bookId: card.bookId,
          grade,
          reviewedAt: now,
          previousDueAt: card.dueAt,
          nextDueAt: scheduled.nextDueAt,
          sessionId,
        })

        const gradeKey = grade === 1 ? 'again' : grade === 2 ? 'good' : 'easy'
        const nextCompleted = [...new Set([...completedEntryIds, entryId])]
        session.cursor = nextCompleted.length
        session.gradeCounts[gradeKey] += 1
        session.cycleStates = cycleStates.map(snapshotCycleState)
        session.stageQueue = [...stageQueue]
        session.completedEntryIds = nextCompleted
        await database.sessions.put(snapshotSession(session))

        return { nextDueAt: scheduled.nextDueAt }
      },
    )
  },

  /**
   * 对会话游标位置的卡片评分。三处写入在同一事务内完成：
   * 卡片调度结果、ReviewLog 追加、会话游标与评分计数推进。
   * 保留给旧调用方/旧测试；新的多阶段学习入口使用 gradeCycle。
   */
  async grade(sessionId: string, entryId: string, grade: Grade): Promise<GradeResult> {
    const policy = await settingsService.getSrsPolicy()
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
        if (session.bookId !== undefined && card.bookId !== session.bookId) {
          throw new Error('卡片不属于当前学习词书，拒绝混学评分')
        }

        const now = Date.now()
        const scheduled = schedule(card, grade, now, policy)
        await database.cards.put(scheduled.card)
        await database.reviewLogs.add({
          id: crypto.randomUUID(),
          entryId,
          bookId: card.bookId,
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

async function queryDueEntryIds(state: 'learning' | 'review', now: number, bookId?: string): Promise<string[]> {
  if (bookId !== undefined) {
    return database.cards
      .where('[bookId+state+dueAt]')
      .between([bookId, state, 0], [bookId, state, now], false, true)
      .sortBy('dueAt')
      .then((cards) => cards.map((card) => card.entryId))
  }
  return database.cards
    .where('[state+dueAt]')
    .between([state, 0], [state, now], false, false)
    .sortBy('dueAt')
    .then((cards) => cards.map((card) => card.entryId))
}

async function queryDueCount(state: 'learning' | 'review', now: number, bookId?: string): Promise<number> {
  if (bookId !== undefined) {
    return database.cards
      .where('[bookId+state+dueAt]')
      .between([bookId, state, 0], [bookId, state, now], false, true)
      .count()
  }
  return database.cards
    .where('[state+dueAt]')
    .between([state, 0], [state, now], false, false)
    .count()
}

async function ensureCardsExist(entryIds: string[], now: number, bookId: string): Promise<void> {
  const existing = await database.cards.bulkGet(entryIds)
  const missing = entryIds.filter((entryId, index) => existing[index] === undefined)
  if (missing.length === 0) return
  await database.cards.bulkPut(missing.map((entryId) => createNewCard(entryId, now, bookId)))
}

/** 旧复习记录可能没有 bookId；按词条目录回查，保证按书统计不把旧数据算丢。 */
function reviewLogBookId(log: ReviewLog): string | undefined {
  if (log.bookId) return log.bookId
  const entry = findEntry(log.entryId)
  return entry ? bookIdOfEntry(entry) : undefined
}

function isEntry(entry: Entry | undefined): entry is Entry {
  return entry !== undefined
}

/**
 * 把旧会话（没有 cycleStates）平滑升级为交错调度状态：
 * 旧 cursor 之前的词视为已完成周期，之后都还在第一遍记忆。
 * 同时按当前队列顺序补全缺失或被移除的 cycleState，避免刷新后卡在已删除词上。
 */
function reconcileCycleStates(
  session: StudySession,
  queueEntryIds: string[],
): StudyCycleState[] {
  const byId = new Map((session.cycleStates ?? []).map((state) => [state.entryId, state]))
  const legacyCursor = Math.min(Math.max(session.cursor, 0), queueEntryIds.length)
  return queueEntryIds.map((entryId, index) => {
    const existing = byId.get(entryId)
    if (existing) return snapshotCycleState(existing)
    const state = createCycleState(entryId)
    if (index < legacyCursor) {
      state.completed = true
      state.memoryGrade = 2
    }
    return state
  })
}

/** stageQueue 只保留仍处于复现阶段、且未完成的词；兼容旧会话的空队列。 */
function reconcileStageQueue(stageQueue: string[] | undefined, states: StudyCycleState[]): string[] {
  const stateById = new Map(states.map((state) => [state.entryId, state]))
  const seen = new Set<string>()
  const result: string[] = []
  for (const entryId of stageQueue ?? []) {
    if (seen.has(entryId)) continue
    const state = stateById.get(entryId)
    const stage = state ? stageOfCycle(state) : undefined
    if (!stage || stage === 'memory') continue
    seen.add(entryId)
    result.push(entryId)
  }
  return result
}
