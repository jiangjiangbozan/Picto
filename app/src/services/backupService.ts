// 数据备份服务（PRD 9.2）：一键导出全部学习状态为单个 JSON 文件；
// 导入前做边界校验（格式、schema 版本、必填结构、重复 ID），恢复前由调用方
// 自动下载当前数据备份并二次确认；恢复后按当前词包校验卡片引用（失效则挂起）。
// 导入为逐条合并：同主键冲突按“更新时间”取舍，较新者胜、持平保留本地；
// 本地存在而备份中没有的记录不删除。settings 无时间字段，冲突时以导入值覆盖（恢复意图）。
import { database } from '@/db/database'
import type { SettingRow } from '@/db/database'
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
import { getPack } from '@/packs/environment-60'
import { syncPackData } from '@/services/packService'
import { settingsService } from '@/services/settingsService'
import { todayInBusinessZone } from '@/core/dayStats'

export const BACKUP_FORMAT = 'picto-backup'
/** v5：随 wordReviews / typingLogs 表（第七阶段）新增；≤4 的旧备份缺少这两张表，导入时按空表处理。 */
export const CURRENT_SCHEMA_VERSION = 5

export interface BackupPayload {
  format: 'picto-backup'
  schemaVersion: number
  exportedAt: number
  packVersion: number
  data: {
    cards: Card[]
    reviewLogs: ReviewLog[]
    notebook: NotebookEntry[]
    sessions: StudySession[]
    settings: SettingRow[]
    imageFeedback: ImageFeedback[]
    dictationLogs: DictationLog[]
    recallLogs: RecallLog[]
    wordReviews: WordReview[]
    typingLogs: TypingLog[]
  }
}

export type BackupTableName =
  | 'cards'
  | 'reviewLogs'
  | 'notebook'
  | 'sessions'
  | 'settings'
  | 'imageFeedback'
  | 'dictationLogs'
  | 'recallLogs'
  | 'wordReviews'
  | 'typingLogs'

/** 单表合并结果：新增（本地无此记录）、覆盖（冲突且导入较新）、跳过（冲突且本地较新或持平）。 */
export interface TableMergeStats {
  added: number
  updated: number
  skipped: number
}

export interface RestoreResult {
  tables: Record<BackupTableName, TableMergeStats>
  suspendedEntryIds: string[]
}

export const backupService = {
  async exportAll(): Promise<BackupPayload> {
    const [cards, reviewLogs, notebook, sessions, settings, imageFeedback, dictationLogs, recallLogs, wordReviews, typingLogs] =
      await Promise.all([
        database.cards.toArray(),
        database.reviewLogs.toArray(),
        database.notebook.toArray(),
        database.sessions.toArray(),
        database.settings.toArray(),
        database.imageFeedback.toArray(),
        database.dictationLogs.toArray(),
        database.recallLogs.toArray(),
        database.wordReviews.toArray(),
        database.typingLogs.toArray(),
      ])
    return {
      format: BACKUP_FORMAT,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      exportedAt: Date.now(),
      packVersion: getPack().version,
      data: {
        cards,
        reviewLogs,
        notebook,
        sessions,
        settings,
        imageFeedback,
        dictationLogs,
        recallLogs,
        wordReviews,
        typingLogs,
      },
    }
  },

  /**
   * 边界校验（general-agents 5.8）：结构不完整、版本过高或存在重复 ID 即拒绝导入。
   * 校验通过后返回可信的 BackupPayload；校验错误抛出 Error（message 面向用户）。
   */
  validateBackup(input: unknown): BackupPayload {
    if (typeof input !== 'object' || input === null) throw new Error('文件内容不是有效的 JSON 对象')
    const payload = input as Partial<BackupPayload>
    if (payload.format !== BACKUP_FORMAT) throw new Error('不是 Picto 备份文件（format 不匹配）')
    if (typeof payload.schemaVersion !== 'number') throw new Error('备份缺少 schemaVersion')
    if (payload.schemaVersion > CURRENT_SCHEMA_VERSION) {
      throw new Error(`备份来自更高版本（v${payload.schemaVersion}），当前仅支持 ≤ v${CURRENT_SCHEMA_VERSION}`)
    }
    const data = payload.data
    if (typeof data !== 'object' || data === null) throw new Error('备份缺少 data 数据区')
    const tables = ['cards', 'reviewLogs', 'notebook', 'sessions', 'settings', 'imageFeedback'] as const
    for (const table of tables) {
      if (!Array.isArray((data as Record<string, unknown>)[table])) {
        throw new Error(`备份缺少数据表：${table}`)
      }
    }
    // v3 起备份含 dictationLogs，v4 起含 recallLogs，v5 起含 wordReviews / typingLogs；
    // 更旧的备份合法，导入时按空表处理。
    const dictationLogs = Array.isArray(data.dictationLogs) ? data.dictationLogs : []
    const recallLogs = Array.isArray(data.recallLogs) ? data.recallLogs : []
    const wordReviews = Array.isArray(data.wordReviews) ? data.wordReviews : []
    const typingLogs = Array.isArray(data.typingLogs) ? data.typingLogs : []
    data.dictationLogs = dictationLogs
    data.recallLogs = recallLogs
    data.wordReviews = wordReviews
    data.typingLogs = typingLogs
    assertUniqueIds('cards', data.cards, (row) => row.entryId)
    assertUniqueIds('reviewLogs', data.reviewLogs, (row) => row.id)
    assertUniqueIds('notebook', data.notebook, (row) => row.id)
    assertUniqueIds('sessions', data.sessions, (row) => row.id)
    assertUniqueIds('settings', data.settings, (row) => row.key)
    assertUniqueIds('imageFeedback', data.imageFeedback, (row) => row.id)
    assertUniqueIds('dictationLogs', data.dictationLogs, (row) => row.id)
    assertUniqueIds('recallLogs', data.recallLogs, (row) => row.id)
    assertUniqueIds('wordReviews', data.wordReviews, (row) => row.entryId)
    assertUniqueIds('typingLogs', data.typingLogs, (row) => row.id)
    return payload as BackupPayload
  },

  /**
   * 逐条合并恢复（PRD 9.2）：十张表在单事务内逐条对比本地记录，
   * 冲突按“更新时间”取舍；随后按当前词包校验卡片引用（失效则挂起）。
   */
  async restoreAll(payload: BackupPayload): Promise<RestoreResult> {
    const data = payload.data
    const tables = await database.transaction(
      'rw',
      [
        database.cards,
        database.reviewLogs,
        database.notebook,
        database.sessions,
        database.settings,
        database.imageFeedback,
        database.dictationLogs,
        database.recallLogs,
        database.wordReviews,
        database.typingLogs,
      ],
      async () => {
        const [cards, reviewLogs, notebook, sessions, settings, imageFeedback, dictationLogs, recallLogs, wordReviews, typingLogs] =
          await Promise.all([
            mergeTable<Card>(database.cards, data.cards, (row) => row.entryId, (row) => row.updatedAt, false),
            mergeTable<ReviewLog>(database.reviewLogs, data.reviewLogs, (row) => row.id, (row) => row.reviewedAt, false),
            mergeTable<NotebookEntry>(database.notebook, data.notebook, (row) => row.id, (row) => row.createdAt, false),
            mergeTable<StudySession>(database.sessions, data.sessions, (row) => row.id, (row) => row.endedAt ?? row.startedAt, false),
            mergeTable<SettingRow>(database.settings, data.settings, (row) => row.key, () => 0, true),
            mergeTable<ImageFeedback>(database.imageFeedback, data.imageFeedback, (row) => row.id, (row) => row.createdAt, false),
            mergeTable<DictationLog>(database.dictationLogs, data.dictationLogs, (row) => row.id, (row) => row.createdAt, false),
            mergeTable<RecallLog>(database.recallLogs, data.recallLogs, (row) => row.id, (row) => row.checkedAt, false),
            mergeTable<WordReview>(database.wordReviews, data.wordReviews, (row) => row.entryId, (row) => row.reviewedAt, false),
            mergeTable<TypingLog>(database.typingLogs, data.typingLogs, (row) => row.id, (row) => row.createdAt, false),
          ])
        return { cards, reviewLogs, notebook, sessions, settings, imageFeedback, dictationLogs, recallLogs, wordReviews, typingLogs }
      },
    )
    const suspendedEntryIds = await syncPackData()
    await settingsService.setPackVersion(getPack().version)
    return { tables, suspendedEntryIds }
  },

  /** 清空本地全部数据（不含词包静态内容）；由设置页二次确认后调用。 */
  async clearAll(): Promise<void> {
    await database.transaction(
      'rw',
      [
        database.cards,
        database.reviewLogs,
        database.notebook,
        database.sessions,
        database.settings,
        database.imageFeedback,
        database.dictationLogs,
        database.recallLogs,
        database.wordReviews,
        database.typingLogs,
      ],
      async () => {
        await Promise.all([
          database.cards.clear(),
          database.reviewLogs.clear(),
          database.notebook.clear(),
          database.sessions.clear(),
          database.settings.clear(),
          database.imageFeedback.clear(),
          database.dictationLogs.clear(),
          database.recallLogs.clear(),
          database.wordReviews.clear(),
          database.typingLogs.clear(),
        ])
      },
    )
  },

  /** 触发浏览器下载 JSON 备份文件。 */
  downloadBackup(payload: BackupPayload): void {
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `picto-backup-${todayInBusinessZone(Date.now())}.json`
    anchor.click()
    URL.revokeObjectURL(url)
  },
}

function assertUniqueIds<T>(table: string, rows: T[], getId: (row: T) => string): void {
  const seen = new Set<string>()
  for (const row of rows) {
    const id = getId(row)
    if (seen.has(id)) throw new Error(`备份数据表 ${table} 存在重复 ID：${id}`)
    seen.add(id)
  }
}

/** 满足合并所需的最小表接口（Dexie Table 的结构子集），避免把合并逻辑绑死在具体表类型上。 */
interface MergeableTable<T> {
  bulkGet(keys: string[]): Promise<Array<T | undefined>>
  add(row: T): Promise<unknown>
  put(row: T): Promise<unknown>
}

/**
 * 单表合并：按主键逐条对比。
 * - 本地没有 → 新增；
 * - 冲突且导入时间更新（或该表约定导入优先）→ 覆盖；
 * - 冲突且本地较新或持平 → 跳过（保留本地）。
 * 本地存在而导入中没有的记录保留不动（合并而非清空覆盖）。
 */
async function mergeTable<T>(
  table: MergeableTable<T>,
  imported: T[],
  getId: (row: T) => string,
  getTimestamp: (row: T) => number,
  importedWinsOnConflict: boolean,
): Promise<TableMergeStats> {
  const existing = await table.bulkGet(imported.map(getId))
  const stats: TableMergeStats = { added: 0, updated: 0, skipped: 0 }
  for (let index = 0; index < imported.length; index += 1) {
    const row = imported[index]!
    const local = existing[index]
    if (!local) {
      await table.add(row)
      stats.added += 1
    } else if (importedWinsOnConflict || getTimestamp(row) > getTimestamp(local)) {
      await table.put(row)
      stats.updated += 1
    } else {
      stats.skipped += 1
    }
  }
  return stats
}
