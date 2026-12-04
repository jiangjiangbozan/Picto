// 数据备份服务（PRD 9.2）：一键导出全部学习状态为单个 JSON 文件；
// 导入前做边界校验（格式、schema 版本、必填结构、重复 ID），恢复前由调用方
// 自动下载当前数据备份并二次确认；恢复后按当前词包校验卡片引用（失效则挂起）。
// 导入策略为「全量覆盖」（先清空后写入），比逐条合并更可预期，风险由自动备份兜底。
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
} from '@/models/learning'
import { getPack } from '@/packs/environment-60'
import { syncPackData } from '@/services/packService'
import { settingsService } from '@/services/settingsService'
import { todayInBusinessZone } from '@/core/dayStats'

export const BACKUP_FORMAT = 'picto-backup'
/** 随 recallLogs 表（第 5 阶段）新增；≤3 的旧备份缺少该表，导入时按空表处理。 */
export const CURRENT_SCHEMA_VERSION = 4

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
  }
}

export interface RestoreResult {
  cards: number
  reviewLogs: number
  notebook: number
  sessions: number
  settings: number
  imageFeedback: number
  dictationLogs: number
  recallLogs: number
  suspendedEntryIds: string[]
}

export const backupService = {
  async exportAll(): Promise<BackupPayload> {
    const [cards, reviewLogs, notebook, sessions, settings, imageFeedback, dictationLogs, recallLogs] =
      await Promise.all([
        database.cards.toArray(),
        database.reviewLogs.toArray(),
        database.notebook.toArray(),
        database.sessions.toArray(),
        database.settings.toArray(),
        database.imageFeedback.toArray(),
        database.dictationLogs.toArray(),
        database.recallLogs.toArray(),
      ])
    return {
      format: BACKUP_FORMAT,
      schemaVersion: CURRENT_SCHEMA_VERSION,
      exportedAt: Date.now(),
      packVersion: getPack().version,
      data: { cards, reviewLogs, notebook, sessions, settings, imageFeedback, dictationLogs, recallLogs },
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
    // v3 起备份含 dictationLogs，v4 起含 recallLogs；更旧的备份合法，导入时按空表处理。
    const dictationLogs = Array.isArray(data.dictationLogs) ? data.dictationLogs : []
    const recallLogs = Array.isArray(data.recallLogs) ? data.recallLogs : []
    data.dictationLogs = dictationLogs
    data.recallLogs = recallLogs
    assertUniqueIds('cards', data.cards, (row) => row.entryId)
    assertUniqueIds('reviewLogs', data.reviewLogs, (row) => row.id)
    assertUniqueIds('notebook', data.notebook, (row) => row.id)
    assertUniqueIds('sessions', data.sessions, (row) => row.id)
    assertUniqueIds('settings', data.settings, (row) => row.key)
    assertUniqueIds('imageFeedback', data.imageFeedback, (row) => row.id)
    assertUniqueIds('dictationLogs', data.dictationLogs, (row) => row.id)
    assertUniqueIds('recallLogs', data.recallLogs, (row) => row.id)
    return payload as BackupPayload
  },

  /** 全量恢复：单事务内清空并写入；随后按当前词包校验卡片引用。 */
  async restoreAll(payload: BackupPayload): Promise<RestoreResult> {
    const data = payload.data
    const result = await database.transaction(
      'rw',
      [database.cards, database.reviewLogs, database.notebook, database.sessions, database.settings, database.imageFeedback, database.dictationLogs, database.recallLogs],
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
        ])
        await Promise.all([
          database.cards.bulkAdd(data.cards),
          database.reviewLogs.bulkAdd(data.reviewLogs),
          database.notebook.bulkAdd(data.notebook),
          database.sessions.bulkAdd(data.sessions),
          database.settings.bulkAdd(data.settings),
          database.imageFeedback.bulkAdd(data.imageFeedback),
          database.dictationLogs.bulkAdd(data.dictationLogs),
          database.recallLogs.bulkAdd(data.recallLogs),
        ])
        return {
          cards: data.cards.length,
          reviewLogs: data.reviewLogs.length,
          notebook: data.notebook.length,
          sessions: data.sessions.length,
          settings: data.settings.length,
          imageFeedback: data.imageFeedback.length,
          dictationLogs: data.dictationLogs.length,
          recallLogs: data.recallLogs.length,
        }
      },
    )
    const suspendedEntryIds = await syncPackData()
    await settingsService.setPackVersion(getPack().version)
    return { ...result, suspendedEntryIds }
  },

  /** 清空本地全部数据（不含词包静态内容）；由设置页二次确认后调用。 */
  async clearAll(): Promise<void> {
    await database.transaction(
      'rw',
      [database.cards, database.reviewLogs, database.notebook, database.sessions, database.settings, database.imageFeedback, database.dictationLogs, database.recallLogs],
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
