// 本地文件夹备份服务（第八阶段，用户要求）：用 File System Access API 绑定本地文件夹，
// 把全部用户数据（backupService.exportAll 的完整负载）写成时间戳 JSON + latest 汇总文件，
// 支持按设置间隔自动保存、保留最近若干份、从 latest 一键恢复。
// 浏览器能力边界（D35）：该 API 仅 Chromium 系可用；自动保存只在应用打开时执行，
// 应用关闭期间无法写入——页面 UI 已向用户明示这一限制。
import { backupService, type RestoreResult } from '@/services/backupService'
import {
  buildBackupFileName,
  isHistoryBackupFile,
  KEEP_BACKUP_COUNT,
  LATEST_FILE_NAME,
  pickFilesToDelete,
} from '@/core/folderBackup'
import { settingsService } from '@/services/settingsService'

export interface FolderBindingInfo {
  handle: FileSystemDirectoryHandle
  name: string
  permission: PermissionState
}

export interface SaveResult {
  fileName: string
  at: number
  deletedOld: number
}

export interface BackupFileInfo {
  name: string
  isLatest: boolean
}

let autoSaveTimer: ReturnType<typeof setInterval> | undefined
let saveInFlight = false

export const folderSyncService = {
  /** 浏览器是否支持目录选择器（Chromium 系可用）。 */
  isSupported(): boolean {
    return typeof window !== 'undefined' && 'showDirectoryPicker' in window
  },

  /** 获取已绑定的文件夹；未绑定返回 undefined。 */
  async getBinding(): Promise<FolderBindingInfo | undefined> {
    const handle = await settingsService.getFolderBinding()
    if (!handle) return undefined
    const permission = await handle.queryPermission({ mode: 'readwrite' })
    return { handle, name: handle.name, permission }
  },

  /** 绑定（或更换）文件夹：目录选择器需用户手势；绑定后权限在本会话内有效。 */
  async bindFolder(): Promise<FolderBindingInfo> {
    const handle = await window.showDirectoryPicker({ mode: 'readwrite' })
    await settingsService.setFolderBinding(handle)
    return { handle, name: handle.name, permission: await handle.queryPermission({ mode: 'readwrite' }) }
  },

  /** 重新授权（权限被浏览器收回或重启后 prompt 时，需用户手势调用）。 */
  async requestPermission(): Promise<boolean> {
    const binding = await this.getBinding()
    if (!binding) return false
    const state = await binding.handle.requestPermission({ mode: 'readwrite' })
    return state === 'granted'
  },

  async unbind(): Promise<void> {
    await settingsService.clearFolderBinding()
  },

  /** 把当前全部数据写入绑定文件夹：时间戳备份 + latest 汇总，并按保留数清理旧备份。 */
  async saveNow(): Promise<SaveResult> {
    const binding = await this.getBinding()
    if (!binding) throw new Error('尚未绑定本地文件夹')
    if (binding.permission !== 'granted') throw new Error('文件夹权限未授权，请先重新授权')

    const payload = await backupService.exportAll()
    const json = JSON.stringify(payload, null, 2)
    const at = Date.now()
    const fileName = buildBackupFileName(at)
    await writeTextFile(binding.handle, fileName, json)
    await writeTextFile(binding.handle, LATEST_FILE_NAME, json)

    // 保留策略：只清理本应用生成的历史备份，保留最新 KEEP_BACKUP_COUNT 份。
    const existing = await listAllFileNames(binding.handle)
    const toDelete = pickFilesToDelete(existing, KEEP_BACKUP_COUNT)
    for (const name of toDelete) {
      await binding.handle.removeEntry(name).catch(() => undefined)
    }

    const result: SaveResult = { fileName, at, deletedOld: toDelete.length }
    await settingsService.setLastAutoSave({ at, status: 'ok', detail: fileName })
    return result
  },

  /** 文件夹内最近的备份文件列表（倒序）。 */
  async listBackups(): Promise<BackupFileInfo[]> {
    const binding = await this.getBinding()
    if (!binding) return []
    const names = (await listAllFileNames(binding.handle))
      .filter((name) => isHistoryBackupFile(name) || name === LATEST_FILE_NAME)
      .sort()
      .reverse()
    return names.map((name) => ({ name, isLatest: name === LATEST_FILE_NAME }))
  },

  /** 从绑定文件夹的 latest 汇总文件恢复（逐条合并语义同常规导入；调用方需二次确认）。 */
  async restoreLatest(): Promise<RestoreResult> {
    const binding = await this.getBinding()
    if (!binding) throw new Error('尚未绑定本地文件夹')
    if (binding.permission !== 'granted') throw new Error('文件夹权限未授权，请先重新授权')
    const file = await binding.handle.getFileHandle(LATEST_FILE_NAME)
    const raw = await file.getFile().then((blob) => blob.text())
    const payload = backupService.validateBackup(JSON.parse(raw))
    return backupService.restoreAll(payload)
  },

  /** 启动自动保存调度：按 settings.autoSaveMinutes 间隔静默保存（0=关闭）。 */
  startAutoSave(): void {
    this.stopAutoSave()
    autoSaveTimer = setInterval(() => {
      void this.runAutoSave()
    }, 60_000)
  },

  stopAutoSave(): void {
    if (autoSaveTimer) clearInterval(autoSaveTimer)
    autoSaveTimer = undefined
  },

  /** 每分钟检查一次：未绑定 / 关闭 / 无权限则跳过；到点执行一次保存。 */
  async runAutoSave(): Promise<void> {
    const [minutes, binding] = await Promise.all([settingsService.getAutoSaveMinutes(), this.getBinding()])
    if (minutes <= 0 || !binding) return
    if (binding.permission !== 'granted') {
      await settingsService.setLastAutoSave({ at: Date.now(), status: 'permission', detail: '权限未授权' })
      return
    }
    const last = await settingsService.getLastAutoSave()
    const elapsed = last ? Date.now() - last.at : Number.POSITIVE_INFINITY
    if (elapsed < minutes * 60_000) return
    if (saveInFlight) return
    saveInFlight = true
    try {
      await this.saveNow()
    } catch (error) {
      await settingsService.setLastAutoSave({
        at: Date.now(),
        status: 'error',
        detail: error instanceof Error ? error.message : String(error),
      })
    } finally {
      saveInFlight = false
    }
  },
}

async function writeTextFile(dir: FileSystemDirectoryHandle, name: string, content: string): Promise<void> {
  const handle = await dir.getFileHandle(name, { create: true })
  const writable = await handle.createWritable()
  await writable.write(content)
  await writable.close()
}

async function listAllFileNames(dir: FileSystemDirectoryHandle): Promise<string[]> {
  const names: string[] = []
  for await (const [name] of dir.entries()) {
    names.push(name)
  }
  return names
}
