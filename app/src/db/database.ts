// Dexie 实例与 schema 版本（PRD 5.3）。
// 表：cards（主键 entryId）、reviewLogs、notebook、sessions、settings（主键 key）。
// 核心索引 [state+dueAt] 支撑到期队列查询；
// 结构变更一律通过 version(n).stores() 的迁移脚本演进，禁止手工改库（general-agents 8.7）。
import Dexie, { type EntityTable } from 'dexie'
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
