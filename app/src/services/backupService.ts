// 数据备份服务（PRD 9.2）：一键导出全部学习状态为单个 JSON 文件；
// 导入前做边界校验（格式、schema 版本、必填结构、重复 ID），恢复前由调用方
// 自动下载当前数据备份并二次确认；恢复后按当前词包校验卡片引用（失效则挂起）。
// 导入为逐条合并：同主键冲突按“更新时间”取舍，较新者胜、持平保留本地；
// 本地存在而备份中没有的记录不删除。settings 无时间字段，冲突时以导入值覆盖（恢复意图）。
import { database } from '@/db/database'
import type { SettingRow } from '@/db/database'
import type { ExamAttempt, ExamPaperRecord } from '@/models/exam'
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
import type { VocabBook, VocabBookEntry } from '@/models/vocab-book'
import type { SynonymCustomGroup, SynonymLog } from '@/models/synonym'
import type { WeeklySnapshot } from '@/models/weekly-snapshot'
import { getPack } from '@/packs/environment-60'
import { reloadEntryCatalog } from '@/services/entryCatalog'
import { syncPackData } from '@/services/packService'
import { settingsService } from '@/services/settingsService'
import { studyPlanService } from '@/services/studyPlanService'
import { todayInBusinessZone } from '@/core/dayStats'
import { downloadBlob } from '@/utils/download'

export const BACKUP_FORMAT = 'picto-backup'
/**
 * v7：随 vocabBooks / vocabEntries 表（词书，用户导入的词汇）新增；
 * resourceFiles（资料库 Blob，可达 GB 级）不纳入 JSON 备份，删除后可经资料库导入功能恢复。
 * ≤6 的旧备份缺少词书两张表，导入时按空表处理。
 * v8：新增 speakingRecordings（口语录音 Blob）。与 resourceFiles 同理不进 JSON 备份——
 * 录音体积大且无法从任何来源重建，但备份文件必须保持可传输；设置页明确提示录音不随备份迁移。
 * v9：新增 examAssets（写作 Task 1 配图 Blob），同样只走媒体备份包，不进 JSON。
 * v10：新增 synonymLogs（同义替换练习记录，只追加），随 JSON 备份导出/合并。
 * v11：新增 weeklySnapshots（历史周报，同周覆盖、按 weekStart 合并）与 synonymCustomGroups（用户自制替换组，按 createdAt 合并）。
 * v12：synonymLogs 补 prompt/answer/meaningZh 快照；synonymCustomGroups 补 updatedAt，冲突改用 updatedAt 取舍。
 * v13：cards 增加 bookId（学习计划按单本词书隔离），reviewLogs/sessions 同步补可选 bookId。
 */
export const CURRENT_SCHEMA_VERSION = 13

/** JSON 备份包含的非媒体表；单一来源，设置页数量与测试都从这里取，避免 schema 增表后文案漂移。 */
export const BACKUP_TABLE_NAMES = [
  'cards',
  'reviewLogs',
  'notebook',
  'sessions',
  'settings',
  'imageFeedback',
  'dictationLogs',
  'recallLogs',
  'wordReviews',
  'typingLogs',
  'examAttempts',
  'examPapers',
  'vocabBooks',
  'vocabEntries',
  'synonymLogs',
  'weeklySnapshots',
  'synonymCustomGroups',
] as const

export const BACKUP_TABLE_COUNT = BACKUP_TABLE_NAMES.length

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
    examAttempts: ExamAttempt[]
    examPapers: ExamPaperRecord[]
    vocabBooks: VocabBook[]
    vocabEntries: VocabBookEntry[]
    synonymLogs: SynonymLog[]
    weeklySnapshots: WeeklySnapshot[]
    synonymCustomGroups: SynonymCustomGroup[]
  }
}

export type BackupTableName = (typeof BACKUP_TABLE_NAMES)[number]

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
    const [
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
      examAttempts,
      examPapers,
      vocabBooks,
      vocabEntries,
      synonymLogs,
      weeklySnapshots,
      synonymCustomGroups,
    ] = await Promise.all([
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
      database.examAttempts.toArray(),
      database.examPapers.toArray(),
      database.vocabBooks.toArray(),
      database.vocabEntries.toArray(),
      database.synonymLogs.toArray(),
      database.weeklySnapshots.toArray(),
      database.synonymCustomGroups.toArray(),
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
        examAttempts,
        examPapers,
        vocabBooks,
        vocabEntries,
        synonymLogs,
        weeklySnapshots,
        synonymCustomGroups,
      },
    }
  },

  /** 库里是否存在用户学习数据（备份健康判定用）：count() 是元数据级操作，
   * 不整表读入内存。settings 不参与判定——它总是有值，不代表学习记录。
   */
  async hasUserData(): Promise<boolean> {
    const [cards, notebook, examAttempts, vocabEntries, speakingRecordings, resourceFiles, synonymLogs, speakingPracticeLogs, weeklySnapshots, synonymCustomGroups] =
      await Promise.all([
        database.cards.count(),
        database.notebook.count(),
        database.examAttempts.count(),
        database.vocabEntries.count(),
        database.speakingRecordings.count(),
        database.resourceFiles.count(),
        database.synonymLogs.count(),
        database.speakingPracticeLogs.count(),
        database.weeklySnapshots.count(),
        database.synonymCustomGroups.count(),
      ])
    return (
      cards +
        notebook +
        examAttempts +
        vocabEntries +
        speakingRecordings +
        resourceFiles +
        synonymLogs +
        speakingPracticeLogs +
        weeklySnapshots +
        synonymCustomGroups >
      0
    )
  },

  /** 各数据表当前条数（迁移向导与导入校验用）：全部 count() 元数据操作，不读整表。 */
  async getInventory(): Promise<{
    cards: number
    reviewLogs: number
    notebook: number
    sessions: number
    dictationLogs: number
    recallLogs: number
    typingLogs: number
    examAttempts: number
    examPapers: number
    vocabBooks: number
    vocabEntries: number
    synonymLogs: number
    weeklySnapshots: number
    synonymCustomGroups: number
  }> {
    const [cards, reviewLogs, notebook, sessions, dictationLogs, recallLogs, typingLogs, examAttempts, examPapers, vocabBooks, vocabEntries, synonymLogs, weeklySnapshots, synonymCustomGroups] =
      await Promise.all([
        database.cards.count(),
        database.reviewLogs.count(),
        database.notebook.count(),
        database.sessions.count(),
        database.dictationLogs.count(),
        database.recallLogs.count(),
        database.typingLogs.count(),
        database.examAttempts.count(),
        database.examPapers.count(),
        database.vocabBooks.count(),
        database.vocabEntries.count(),
        database.synonymLogs.count(),
        database.weeklySnapshots.count(),
        database.synonymCustomGroups.count(),
      ])
    return { cards, reviewLogs, notebook, sessions, dictationLogs, recallLogs, typingLogs, examAttempts, examPapers, vocabBooks, vocabEntries, synonymLogs, weeklySnapshots, synonymCustomGroups }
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
    // v3 起备份含 dictationLogs，v4 起含 recallLogs，v5 起含 wordReviews / typingLogs，
    // v6 起含 examAttempts / examPapers，v7 起含 vocabBooks / vocabEntries；
    // 更旧的备份合法，导入时按空表处理。
    const dictationLogs = Array.isArray(data.dictationLogs) ? data.dictationLogs : []
    const recallLogs = Array.isArray(data.recallLogs) ? data.recallLogs : []
    const wordReviews = Array.isArray(data.wordReviews) ? data.wordReviews : []
    const typingLogs = Array.isArray(data.typingLogs) ? data.typingLogs : []
    const examAttempts = Array.isArray(data.examAttempts) ? data.examAttempts : []
    const examPapers = Array.isArray(data.examPapers) ? data.examPapers : []
    const vocabBooks = Array.isArray(data.vocabBooks) ? data.vocabBooks : []
    const vocabEntries = Array.isArray(data.vocabEntries) ? data.vocabEntries : []
    const synonymLogs = Array.isArray(data.synonymLogs) ? data.synonymLogs : []
    const weeklySnapshots = Array.isArray(data.weeklySnapshots) ? data.weeklySnapshots : []
    const synonymCustomGroups = Array.isArray(data.synonymCustomGroups) ? data.synonymCustomGroups : []
    data.dictationLogs = dictationLogs
    data.recallLogs = recallLogs
    data.wordReviews = wordReviews
    data.typingLogs = typingLogs
    data.examAttempts = examAttempts
    data.examPapers = examPapers
    data.vocabBooks = vocabBooks
    data.vocabEntries = vocabEntries
    data.synonymLogs = synonymLogs
    data.weeklySnapshots = weeklySnapshots
    data.synonymCustomGroups = synonymCustomGroups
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
    assertUniqueIds('examAttempts', data.examAttempts, (row) => row.id)
    assertUniqueIds('examPapers', data.examPapers, (row) => row.paperId)
    assertUniqueIds('vocabBooks', data.vocabBooks, (row) => row.bookId)
    assertUniqueIds('vocabEntries', data.vocabEntries, (row) => row.id)
    assertUniqueIds('synonymLogs', data.synonymLogs, (row) => row.id)
    assertUniqueIds('weeklySnapshots', data.weeklySnapshots, (row) => row.weekStart)
    assertUniqueIds('synonymCustomGroups', data.synonymCustomGroups, (row) => row.id)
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
        database.examAttempts,
        database.examPapers,
        database.vocabBooks,
        database.vocabEntries,
        database.synonymLogs,
        database.weeklySnapshots,
        database.synonymCustomGroups,
      ],
      async () => {
        const [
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
          examAttempts,
          examPapers,
          vocabBooks,
          vocabEntries,
          synonymLogs,
          weeklySnapshots,
          synonymCustomGroups,
        ] = await Promise.all([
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
          mergeTable<ExamAttempt>(database.examAttempts, data.examAttempts, (row) => row.id, (row) => row.updatedAt, false),
          mergeTable<ExamPaperRecord>(database.examPapers, data.examPapers, (row) => row.paperId, (row) => row.importedAt, false),
          mergeTable<VocabBook>(database.vocabBooks, data.vocabBooks, (row) => row.bookId, (row) => row.importedAt, false),
          mergeTable<VocabBookEntry>(database.vocabEntries, data.vocabEntries, (row) => row.id, () => 0, true),
          mergeTable<SynonymLog>(database.synonymLogs, data.synonymLogs, (row) => row.id, (row) => row.createdAt, false),
          mergeTable<WeeklySnapshot>(database.weeklySnapshots, data.weeklySnapshots, (row) => row.weekStart, () => 0, true),
          mergeTable<SynonymCustomGroup>(database.synonymCustomGroups, data.synonymCustomGroups, (row) => row.id, (row) => row.updatedAt ?? row.createdAt, false),
        ])
        return {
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
          examAttempts,
          examPapers,
          vocabBooks,
          vocabEntries,
          synonymLogs,
          weeklySnapshots,
          synonymCustomGroups,
        }
      },
    )
    // 词书词条可能被备份恢复，词条目录全量重建后再校验卡片引用。
    await reloadEntryCatalog()
    const suspendedEntryIds = await syncPackData()
    // 旧备份的 cards 可能没有 bookId；按恢复后的词条目录补齐，避免新计划漏掉历史卡片。
    await studyPlanService.reconcileCardBookIds()
    await settingsService.setPackVersion(getPack().version)
    return { tables, suspendedEntryIds }
  },

  /** 清空本地全部数据（不含词包静态内容与资料库 Blob，后者可重新导入）；由设置页二次确认后调用。 */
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
        database.examAttempts,
        database.examPapers,
        database.vocabBooks,
        database.vocabEntries,
        database.speakingRecordings,
        database.examAssets,
        database.synonymLogs,
        database.speakingPracticeLogs,
        database.weeklySnapshots,
        database.synonymCustomGroups,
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
          database.examAttempts.clear(),
          database.examPapers.clear(),
          database.vocabBooks.clear(),
          database.vocabEntries.clear(),
          database.speakingRecordings.clear(),
          database.examAssets.clear(),
        database.synonymLogs.clear(),
        database.speakingPracticeLogs.clear(),
        database.weeklySnapshots.clear(),
        database.synonymCustomGroups.clear(),
      ])
      },
    )
    await reloadEntryCatalog()
  },

  /** 触发浏览器下载 JSON 备份文件。 */
  downloadBackup(payload: BackupPayload): void {
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
    downloadBlob(blob, `picto-backup-${todayInBusinessZone(Date.now())}.json`)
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
