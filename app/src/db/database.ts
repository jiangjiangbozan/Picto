// Dexie 实例与 schema 版本（PRD 5.3）。
// 表：cards（主键 entryId）、reviewLogs、notebook、sessions、settings（主键 key）。
// 核心索引 [state+dueAt] 支撑到期队列查询；
// 结构变更一律通过 version(n).stores() 的迁移脚本演进，禁止手工改库（general-agents 8.7）。
import Dexie, { type EntityTable } from 'dexie'
import type { ExamAsset, ExamAttempt, ExamPaperRecord, SpeakingRecording } from '@/models/exam'
import type { ResourceFile } from '@/models/library'
import type { SpeakingPracticeLog } from '@/models/speaking-practice'
import type { SynonymCustomGroup, SynonymLog } from '@/models/synonym'
import type { WeeklySnapshot } from '@/models/weekly-snapshot'
import type { VocabBook, VocabBookEntry } from '@/models/vocab-book'
import { KNOWN_BOOK_IDS } from '@/models/vocab-book'
import type {
  Card,
  DictationLog,
  ImageFeedback,
  NotebookEntry,
  RecallLog,
  ReviewLog,
  StudySession,
  TypingLog,
  WordReview,
} from '@/models/learning'

export interface SettingRow {
  key: string
  value: unknown
}

export type PictoDatabase = Dexie & {
  cards: EntityTable<Card, 'entryId'>
  reviewLogs: EntityTable<ReviewLog, 'id'>
  notebook: EntityTable<NotebookEntry, 'id'>
  sessions: EntityTable<StudySession, 'id'>
  settings: EntityTable<SettingRow, 'key'>
  imageFeedback: EntityTable<ImageFeedback, 'id'>
  dictationLogs: EntityTable<DictationLog, 'id'>
  recallLogs: EntityTable<RecallLog, 'id'>
  wordReviews: EntityTable<WordReview, 'entryId'>
  typingLogs: EntityTable<TypingLog, 'id'>
  examAttempts: EntityTable<ExamAttempt, 'id'>
  examPapers: EntityTable<ExamPaperRecord, 'paperId'>
  vocabBooks: EntityTable<VocabBook, 'bookId'>
  vocabEntries: EntityTable<VocabBookEntry, 'id'>
  resourceFiles: EntityTable<ResourceFile, 'id'>
  speakingRecordings: EntityTable<SpeakingRecording, 'id'>
  examAssets: EntityTable<ExamAsset, 'id'>
  synonymLogs: EntityTable<SynonymLog, 'id'>
  speakingPracticeLogs: EntityTable<SpeakingPracticeLog, 'id'>
  weeklySnapshots: EntityTable<WeeklySnapshot, 'weekStart'>
  synonymCustomGroups: EntityTable<SynonymCustomGroup, 'id'>
}

export const database = new Dexie('picto') as PictoDatabase

database.version(1).stores({
  cards: 'entryId, state, dueAt, [state+dueAt], updatedAt',
  reviewLogs: 'id, entryId, reviewedAt, sessionId',
  notebook: 'id, entryId, createdAt',
  sessions: 'id, startedAt, endedAt',
  settings: 'key',
})

// v2：新增 imageFeedback 表（第 2 周图片帮助度反馈），仅加表不改动既有表结构，
// 老用户升级时 v1 数据原样保留（Dexie 按版本链执行迁移）。
database.version(2).stores({
  cards: 'entryId, state, dueAt, [state+dueAt], updatedAt',
  reviewLogs: 'id, entryId, reviewedAt, sessionId',
  notebook: 'id, entryId, createdAt',
  sessions: 'id, startedAt, endedAt',
  settings: 'key',
  imageFeedback: 'id, entryId, createdAt',
})

// v3：新增 dictationLogs 表（第 3 周词汇听写，独立于 SRS 统计），仅加表不改动既有表结构。
database.version(3).stores({
  cards: 'entryId, state, dueAt, [state+dueAt], updatedAt',
  reviewLogs: 'id, entryId, reviewedAt, sessionId',
  notebook: 'id, entryId, createdAt',
  sessions: 'id, startedAt, endedAt',
  settings: 'key',
  imageFeedback: 'id, entryId, createdAt',
  dictationLogs: 'id, entryId, createdAt',
})

// v4：新增 recallLogs 表（24 小时 / 7 日回忆检查）；[entryId+stage] 唯一索引保证每词每阶段只记一次。
database.version(4).stores({
  cards: 'entryId, state, dueAt, [state+dueAt], updatedAt',
  reviewLogs: 'id, entryId, reviewedAt, sessionId',
  notebook: 'id, entryId, createdAt',
  sessions: 'id, startedAt, endedAt',
  settings: 'key',
  imageFeedback: 'id, entryId, createdAt',
  dictationLogs: 'id, entryId, createdAt',
  recallLogs: '&id, entryId, stage, &[entryId+stage], checkedAt',
})

// v5：新增 wordReviews（人工审核决定，PRD 5.4）与 typingLogs（打字练习记录，第七阶段）；
// 仅加表不改动既有表结构。
database.version(5).stores({
  cards: 'entryId, state, dueAt, [state+dueAt], updatedAt',
  reviewLogs: 'id, entryId, reviewedAt, sessionId',
  notebook: 'id, entryId, createdAt',
  sessions: 'id, startedAt, endedAt',
  settings: 'key',
  imageFeedback: 'id, entryId, createdAt',
  dictationLogs: 'id, entryId, createdAt',
  recallLogs: '&id, entryId, stage, &[entryId+stage], checkedAt',
  wordReviews: '&entryId, status, reviewedAt',
  typingLogs: '&id, mode, createdAt',
})

// v6：新增 examAttempts（雅思机考作答与成绩单快照）与 examPapers（用户导入的套题）。
// 内置套题仍来自打包 JSON 不入库；仅加表不改动既有表结构。
database.version(6).stores({
  cards: 'entryId, state, dueAt, [state+dueAt], updatedAt',
  reviewLogs: 'id, entryId, reviewedAt, sessionId',
  notebook: 'id, entryId, createdAt',
  sessions: 'id, startedAt, endedAt',
  settings: 'key',
  imageFeedback: 'id, entryId, createdAt',
  dictationLogs: 'id, entryId, createdAt',
  recallLogs: '&id, entryId, stage, &[entryId+stage], checkedAt',
  wordReviews: '&entryId, status, reviewedAt',
  typingLogs: '&id, mode, createdAt',
  examAttempts: '&id, paperId, status, startedAt, updatedAt, [paperId+status]',
  examPapers: '&paperId, importedAt',
})

// v7：新增词书（vocabBooks 元数据 + vocabEntries 词条，用户从本地 Excel/PDF 导入）
// 与资料库（resourceFiles：真题/解析 PDF、听力音频 Blob 直接入库）。
// 词条缓存进内存目录（entryCatalog），学习系统按统一词条消费；仅加表不改动既有表结构。
database.version(7).stores({
  cards: 'entryId, state, dueAt, [state+dueAt], updatedAt',
  reviewLogs: 'id, entryId, reviewedAt, sessionId',
  notebook: 'id, entryId, createdAt',
  sessions: 'id, startedAt, endedAt',
  settings: 'key',
  imageFeedback: 'id, entryId, createdAt',
  dictationLogs: 'id, entryId, createdAt',
  recallLogs: '&id, entryId, stage, &[entryId+stage], checkedAt',
  wordReviews: '&entryId, status, reviewedAt',
  typingLogs: '&id, mode, createdAt',
  examAttempts: '&id, paperId, status, startedAt, updatedAt, [paperId+status]',
  examPapers: '&paperId, importedAt',
  vocabBooks: '&bookId, importedAt',
  vocabEntries: '&id, bookId, lemma, [bookId+order], [bookId+lemma]',
  resourceFiles: '&id, kind, bookNo, importedAt, [kind+bookNo]',
})

// v8：新增口语录音表（speakingRecordings）。录音是用户声音，Blob 直接入库、
// 仅存本机且不进 JSON 备份；按 [attemptId+questionId] 唯一，重录即覆盖。
// 仅加表，既有表结构不动。
database.version(8).stores({
  cards: 'entryId, state, dueAt, [state+dueAt], updatedAt',
  reviewLogs: 'id, entryId, reviewedAt, sessionId',
  notebook: 'id, entryId, createdAt',
  sessions: 'id, startedAt, endedAt',
  settings: 'key',
  imageFeedback: 'id, entryId, createdAt',
  dictationLogs: 'id, entryId, createdAt',
  recallLogs: '&id, entryId, stage, &[entryId+stage], checkedAt',
  wordReviews: '&entryId, status, reviewedAt',
  typingLogs: '&id, mode, createdAt',
  examAttempts: '&id, paperId, status, startedAt, updatedAt, [paperId+status]',
  examPapers: '&paperId, importedAt',
  vocabBooks: '&bookId, importedAt',
  vocabEntries: '&id, bookId, lemma, [bookId+order], [bookId+lemma]',
  resourceFiles: '&id, kind, bookNo, importedAt, [kind+bookNo]',
  speakingRecordings: '&id, attemptId, questionId, &[attemptId+questionId], createdAt',
})

// v9：新增机考配图表（examAssets）：写作 Task 1 的图表/地图以 Blob 入库，
// 每题最多一张（[paperId+questionId] 唯一）。仅加表，既有表结构不动。
database.version(9).stores({
  cards: 'entryId, state, dueAt, [state+dueAt], updatedAt',
  reviewLogs: 'id, entryId, reviewedAt, sessionId',
  notebook: 'id, entryId, createdAt',
  sessions: 'id, startedAt, endedAt',
  settings: 'key',
  imageFeedback: 'id, entryId, createdAt',
  dictationLogs: 'id, entryId, createdAt',
  recallLogs: '&id, entryId, stage, &[entryId+stage], checkedAt',
  wordReviews: '&entryId, status, reviewedAt',
  typingLogs: '&id, mode, createdAt',
  examAttempts: '&id, paperId, status, startedAt, updatedAt, [paperId+status]',
  examPapers: '&paperId, importedAt',
  vocabBooks: '&bookId, importedAt',
  vocabEntries: '&id, bookId, lemma, [bookId+order], [bookId+lemma]',
  resourceFiles: '&id, kind, bookNo, importedAt, [kind+bookNo]',
  speakingRecordings: '&id, attemptId, questionId, &[attemptId+questionId], createdAt',
  examAssets: '&id, paperId, questionId, &[paperId+questionId], importedAt',
})

// v10：新增 synonymLogs（同义替换练习记录，只追加，进 JSON 备份）与
// speakingPracticeLogs（口语独立练习录音，Blob 入库仅存本机，不进 JSON 备份、走媒体备份包）。
// 仅加表，既有表结构不动。
database.version(10).stores({
  cards: 'entryId, state, dueAt, [state+dueAt], updatedAt',
  reviewLogs: 'id, entryId, reviewedAt, sessionId',
  notebook: 'id, entryId, createdAt',
  sessions: 'id, startedAt, endedAt',
  settings: 'key',
  imageFeedback: 'id, entryId, createdAt',
  dictationLogs: 'id, entryId, createdAt',
  recallLogs: '&id, entryId, stage, &[entryId+stage], checkedAt',
  wordReviews: '&entryId, status, reviewedAt',
  typingLogs: '&id, mode, createdAt',
  examAttempts: '&id, paperId, status, startedAt, updatedAt, [paperId+status]',
  examPapers: '&paperId, importedAt',
  vocabBooks: '&bookId, importedAt',
  vocabEntries: '&id, bookId, lemma, [bookId+order], [bookId+lemma]',
  resourceFiles: '&id, kind, bookNo, importedAt, [kind+bookNo]',
  speakingRecordings: '&id, attemptId, questionId, &[attemptId+questionId], createdAt',
  examAssets: '&id, paperId, questionId, &[paperId+questionId], importedAt',
  synonymLogs: '&id, groupId, createdAt',
  speakingPracticeLogs: '&id, deckId, part, questionId, createdAt',
})

// v11：新增 weeklySnapshots（历史周报，按业务时区周一起始日幂等覆盖）与
// synonymCustomGroups（用户自制的同义替换组）。两表都进 JSON 备份；仅加表，既有表结构不动。
database.version(11).stores({
  cards: 'entryId, state, dueAt, [state+dueAt], updatedAt',
  reviewLogs: 'id, entryId, reviewedAt, sessionId',
  notebook: 'id, entryId, createdAt',
  sessions: 'id, startedAt, endedAt',
  settings: 'key',
  imageFeedback: 'id, entryId, createdAt',
  dictationLogs: 'id, entryId, createdAt',
  recallLogs: '&id, entryId, stage, &[entryId+stage], checkedAt',
  wordReviews: '&entryId, status, reviewedAt',
  typingLogs: '&id, mode, createdAt',
  examAttempts: '&id, paperId, status, startedAt, updatedAt, [paperId+status]',
  examPapers: '&paperId, importedAt',
  vocabBooks: '&bookId, importedAt',
  vocabEntries: '&id, bookId, lemma, [bookId+order], [bookId+lemma]',
  resourceFiles: '&id, kind, bookNo, importedAt, [kind+bookNo]',
  speakingRecordings: '&id, attemptId, questionId, &[attemptId+questionId], createdAt',
  examAssets: '&id, paperId, questionId, &[paperId+questionId], importedAt',
  synonymLogs: '&id, groupId, createdAt',
  speakingPracticeLogs: '&id, deckId, part, questionId, createdAt',
  weeklySnapshots: '&weekStart, createdAt',
  synonymCustomGroups: '&id, createdAt',
})

// v12：同义替换历史快照与自制组编辑。
// - synonymLogs 新增 prompt/answer/meaningZh 可选快照（旧记录不回填，界面按 groupId 回查）；
// - synonymCustomGroups 新增 updatedAt，旧记录在升级时补为 createdAt，备份合并按 updatedAt 取舍。
// 字段变更不改变主键与既有表关系，仍沿用同一批表。
database.version(12).stores({
  cards: 'entryId, state, dueAt, [state+dueAt], updatedAt',
  reviewLogs: 'id, entryId, reviewedAt, sessionId',
  notebook: 'id, entryId, createdAt',
  sessions: 'id, startedAt, endedAt',
  settings: 'key',
  imageFeedback: 'id, entryId, createdAt',
  dictationLogs: 'id, entryId, createdAt',
  recallLogs: '&id, entryId, stage, &[entryId+stage], checkedAt',
  wordReviews: '&entryId, status, reviewedAt',
  typingLogs: '&id, mode, createdAt',
  examAttempts: '&id, paperId, status, startedAt, updatedAt, [paperId+status]',
  examPapers: '&paperId, importedAt',
  vocabBooks: '&bookId, importedAt',
  vocabEntries: '&id, bookId, lemma, [bookId+order], [bookId+lemma]',
  resourceFiles: '&id, kind, bookNo, importedAt, [kind+bookNo]',
  speakingRecordings: '&id, attemptId, questionId, &[attemptId+questionId], createdAt',
  examAssets: '&id, paperId, questionId, &[paperId+questionId], importedAt',
  synonymLogs: '&id, groupId, createdAt',
  speakingPracticeLogs: '&id, deckId, part, questionId, createdAt',
  weeklySnapshots: '&weekStart, createdAt',
  synonymCustomGroups: '&id, createdAt, updatedAt',
}).upgrade(async (transaction) => {
  await transaction
    .table('synonymCustomGroups')
    .toCollection()
    .modify((row: SynonymCustomGroup) => {
      if (typeof row.updatedAt !== 'number') row.updatedAt = row.createdAt
    })
})

// v13：单词学习计划按词书隔离。
// - cards 增加 bookId 与 [bookId+state+dueAt]，已有卡片按词条目录回填所属词书；
// - reviewLogs 增加可选 bookId（旧记录尽量回填，统计可按书过滤）；
// - sessions 增加可选 bookId；旧的“多书混排”未结束会话标记中断，避免恢复后再次混学。
// 历史进度不删除：旧卡片只是归到各自词书，切换词书即可继续。
database.version(13).stores({
  cards: 'entryId, bookId, state, dueAt, [state+dueAt], [bookId+state+dueAt], updatedAt',
  reviewLogs: 'id, entryId, bookId, reviewedAt, sessionId',
  notebook: 'id, entryId, createdAt',
  sessions: 'id, bookId, startedAt, endedAt',
  settings: 'key',
  imageFeedback: 'id, entryId, createdAt',
  dictationLogs: 'id, entryId, createdAt',
  recallLogs: '&id, entryId, stage, &[entryId+stage], checkedAt',
  wordReviews: '&entryId, status, reviewedAt',
  typingLogs: '&id, mode, createdAt',
  examAttempts: '&id, paperId, status, startedAt, updatedAt, [paperId+status]',
  examPapers: '&paperId, importedAt',
  vocabBooks: '&bookId, importedAt',
  vocabEntries: '&id, bookId, lemma, [bookId+order], [bookId+lemma]',
  resourceFiles: '&id, kind, bookNo, importedAt, [kind+bookNo]',
  speakingRecordings: '&id, attemptId, questionId, &[attemptId+questionId], createdAt',
  examAssets: '&id, paperId, questionId, &[paperId+questionId], importedAt',
  synonymLogs: '&id, groupId, createdAt',
  speakingPracticeLogs: '&id, deckId, part, questionId, createdAt',
  weeklySnapshots: '&weekStart, createdAt',
  synonymCustomGroups: '&id, createdAt, updatedAt',
}).upgrade(async (transaction) => {
  const builtinBookId = KNOWN_BOOK_IDS.zhenjing
  const vocabRows = (await transaction.table('vocabEntries').toArray()) as VocabBookEntry[]
  const bookByEntryId = new Map(vocabRows.map((row) => [row.id, row.bookId]))
  const resolveBookId = (entryId: string): string => bookByEntryId.get(entryId) ?? builtinBookId

  const cards = (await transaction.table('cards').toArray()) as Card[]
  const normalizedCards = cards.map((card) => {
    const bookId = card.bookId && card.bookId !== '' ? card.bookId : resolveBookId(card.entryId)
    return { ...card, bookId }
  })
  await transaction.table('cards').bulkPut(normalizedCards)

  const cardBook = new Map(normalizedCards.map((card) => [card.entryId, card.bookId]))
  const logs = (await transaction.table('reviewLogs').toArray()) as ReviewLog[]
  const normalizedLogs = logs
    .filter((log) => !log.bookId)
    .map((log) => ({ ...log, bookId: cardBook.get(log.entryId) ?? resolveBookId(log.entryId) }))
  if (normalizedLogs.length > 0) await transaction.table('reviewLogs').bulkPut(normalizedLogs)

  const sessions = (await transaction.table('sessions').toArray()) as StudySession[]
  const normalizedSessions = sessions.map((session) => {
    const bookIds = new Set(
      session.queueEntryIds.map((entryId) => cardBook.get(entryId) ?? resolveBookId(entryId)),
    )
    if (bookIds.size === 1) {
      return { ...session, bookId: [...bookIds][0] }
    }
    // 旧的多书队列无法在不丢失游标语义的前提下拆分：保留历史，但不再作为可恢复会话。
    return { ...session, interrupted: true }
  })
  await transaction.table('sessions').bulkPut(normalizedSessions)
})
