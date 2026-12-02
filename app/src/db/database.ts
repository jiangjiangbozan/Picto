// Dexie 实例与 schema 版本（PRD 5.3）。
// 表：cards（主键 entryId）、reviewLogs、notebook、sessions、settings（主键 key）。
// 核心索引 [state+dueAt] 支撑到期队列查询；
// 结构变更一律通过 version(n).stores() 的迁移脚本演进，禁止手工改库（general-agents 8.7）。
import Dexie, { type EntityTable } from 'dexie'
import type { Card, NotebookEntry, ReviewLog, StudySession } from '@/models/learning'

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
}

export const database = new Dexie('picto') as PictoDatabase

database.version(1).stores({
  cards: 'entryId, state, dueAt, [state+dueAt], updatedAt',
  reviewLogs: 'id, entryId, reviewedAt, sessionId',
  notebook: 'id, entryId, createdAt',
  sessions: 'id, startedAt, endedAt',
  settings: 'key',
})
