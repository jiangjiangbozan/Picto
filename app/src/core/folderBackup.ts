// 本地文件夹备份的纯函数：备份文件命名、识别与保留策略，便于单测。
export const BACKUP_FILE_PREFIX = 'picto-backup-'
export const LATEST_FILE_NAME = 'picto-backup-latest.json'
/** 文件夹内最多保留的历史备份数（超出按文件名时间倒序删除最旧的）。 */
export const KEEP_BACKUP_COUNT = 10

/** 是否为本应用生成的时间戳备份文件（latest 汇总文件不算历史文件）。 */
export function isHistoryBackupFile(name: string): boolean {
  return name.startsWith(BACKUP_FILE_PREFIX) && name.endsWith('.json') && name !== LATEST_FILE_NAME
}

/** 生成时间戳备份文件名：picto-backup-YYYYMMDD-HHmmss.json（按名称排序即按时间排序）。 */
export function buildBackupFileName(at: number): string {
  const date = new Date(at)
  const pad = (value: number) => String(value).padStart(2, '0')
  const stamp = `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
  return `${BACKUP_FILE_PREFIX}${stamp}.json`
}

/** 从文件夹文件列表中挑出需要删除的历史备份名（保留最新 keep 个，其余按时间从旧到新删除）。 */
export function pickFilesToDelete(names: string[], keep: number): string[] {
  const histories = names.filter(isHistoryBackupFile).sort()
  if (histories.length <= keep) return []
  return histories.slice(0, histories.length - keep)
}
