// 本地文件夹备份服务（第八阶段，用户要求）：用 File System Access API 绑定本地文件夹，
// 把全部用户数据（backupService.exportAll 的完整负载）写成时间戳 JSON + latest 汇总文件，
// 支持按设置间隔自动保存、保留最近若干份、从 latest 一键恢复。
// 浏览器能力边界（D35）：该 API 仅 Chromium 系可用；自动保存只在应用打开时执行，
// 应用关闭期间无法写入——页面 UI 已向用户明示这一限制。
import { backupService, type RestoreResult } from '@/services/backupService'
import { mediaBackupService, type MediaRestoreResult } from '@/services/mediaBackupService'
import { buildMediaPackFileName } from '@/core/mediaPack'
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

export interface BackupListResult {
  files: BackupFileInfo[]
  /** 目录条目超过扫描上限时为 true：只列出已扫描到的部分，不代表目录里只有这些。 */
  truncated: boolean
}

/** 目录扫描上限（D45）：绑定的文件夹可能是下载目录、盘符根目录等超大目录，
 *  逐条遍历全部条目会让设置页长时间无响应，因此只扫描有限条数并在截断时如实标注。 */
const MAX_DIR_ENTRIES = 2000

/** 媒体自动备份的固定汇总文件；手动导出的时间戳包仍保留，latest 便于从文件夹直接选最近一份。 */
export const MEDIA_LATEST_FILE_NAME = 'Picto-media-latest.picto-media'

let autoSaveTimer: ReturnType<typeof setInterval> | undefined
let saveInFlight = false
let mediaSaveInFlight = false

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
    // 目录过大被截断时不清理：宁可留下旧备份，也不能凭残缺列表删错文件。
    const existing = await listAllFileNames(binding.handle, MAX_DIR_ENTRIES)
    const toDelete = existing.truncated ? [] : pickFilesToDelete(existing.names, KEEP_BACKUP_COUNT)
    for (const name of toDelete) {
      await binding.handle.removeEntry(name).catch(() => undefined)
    }

    const result: SaveResult = { fileName, at, deletedOld: toDelete.length }
    await settingsService.setLastAutoSave({ at, status: 'ok', detail: fileName })
    return result
  },

  /**
   * 把全部媒体写进绑定文件夹：时间戳包 + latest 汇总。
   * 只有用户显式开启媒体自动保存或点「立即备份媒体」才会执行；包可能很大，不能套用 JSON 的默认 5 分钟。
   */
  async saveMediaNow(): Promise<{ fileName: string; count: number; at: number }> {
    const binding = await this.getBinding()
    if (!binding) throw new Error('尚未绑定本地文件夹')
    if (binding.permission !== 'granted') throw new Error('文件夹权限未授权，请先重新授权')
    const at = Date.now()
    const { blob, count } = await mediaBackupService.buildPack(at)
    if (count === 0) {
      await settingsService.setLastAutoMediaSave({ at, status: 'ok', detail: '没有媒体文件' })
      return { fileName: '', count: 0, at }
    }
    const fileName = buildMediaPackFileName(at)
    await writeBlobFile(binding.handle, fileName, blob)
    await writeBlobFile(binding.handle, MEDIA_LATEST_FILE_NAME, blob)
    await settingsService.setLastAutoMediaSave({ at, status: 'ok', detail: fileName })
    return { fileName, count, at }
  },

  /** 文件夹内最近的备份文件列表（倒序）。调用方按需触发，页面挂载时不自动扫描大目录（D45）。 */
  async listBackups(): Promise<BackupListResult> {
    const binding = await this.getBinding()
    if (!binding) return { files: [], truncated: false }
    const { names, truncated } = await listAllFileNames(binding.handle, MAX_DIR_ENTRIES)
    const backups = names
      .filter((name) => isHistoryBackupFile(name) || name === LATEST_FILE_NAME)
      .sort()
      .reverse()
    return { files: backups.map((name) => ({ name, isLatest: name === LATEST_FILE_NAME })), truncated }
  },

  /** 从绑定文件夹的 latest 汇总文件恢复（逐条合并语义同常规导入；调用方需二次确认）。 */
  async restoreLatest(): Promise<RestoreResult> {
    return this.restoreFile(LATEST_FILE_NAME)
  },

  /**
   * 从绑定文件夹的指定备份恢复：只允许 latest 或本应用生成的历史备份文件名，
   * 防止 UI 传任意路径去读目录外的文件；调用方仍需二次确认。
   */
  async restoreFile(name: string): Promise<RestoreResult> {
    if (name !== LATEST_FILE_NAME && !isHistoryBackupFile(name)) {
      throw new Error('不是可恢复的 Picto 备份文件')
    }
    const binding = await this.getBinding()
    if (!binding) throw new Error('尚未绑定本地文件夹')
    if (binding.permission !== 'granted') throw new Error('文件夹权限未授权，请先重新授权')
    const file = await binding.handle.getFileHandle(name)
    const raw = await file.getFile().then((blob) => blob.text())
    const payload = backupService.validateBackup(JSON.parse(raw))
    return backupService.restoreAll(payload)
  },

  /** 从绑定文件夹恢复最近一次媒体包（Picto-media-latest.picto-media）；没有该文件时给出可读错误。 */
  async restoreMediaLatest(): Promise<MediaRestoreResult> {
    return this.restoreMediaFile(MEDIA_LATEST_FILE_NAME)
  },

  /**
   * 从绑定文件夹恢复指定媒体包：只允许 latest 或本应用生成的 picto-media-YYYYMMDD-HHmmss 文件名，
   * 不接受任意路径；调用方仍需二次确认。
   */
  async restoreMediaFile(name: string): Promise<MediaRestoreResult> {
    if (name !== MEDIA_LATEST_FILE_NAME && !/^picto-media-\d{8}-\d{6}\.picto-media$/.test(name)) {
      throw new Error('不是可恢复的 Picto 媒体备份文件')
    }
    const binding = await this.getBinding()
    if (!binding) throw new Error('尚未绑定本地文件夹')
    if (binding.permission !== 'granted') throw new Error('文件夹权限未授权，请先重新授权')
    let file: File
    try {
      const handle = await binding.handle.getFileHandle(name)
      file = await handle.getFile()
    } catch {
      throw new Error(`文件夹内没有找到 ${name}，请先开启媒体自动备份或手动备份一次媒体`)
    }
    return mediaBackupService.restore(file)
  },

  /** 启动自动保存调度：按 settings.autoSaveMinutes 间隔静默保存（0=关闭）。 */
  startAutoSave(): void {
    this.stopAutoSave()
    autoSaveTimer = setInterval(() => {
      void this.runAutoSave()
      void this.runAutoMediaSave()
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

  /** 媒体自动保存：独立间隔、默认关闭；每次检查是否有媒体，空库不写空包。 */
  async runAutoMediaSave(): Promise<void> {
    const [minutes, binding] = await Promise.all([settingsService.getAutoMediaSaveMinutes(), this.getBinding()])
    if (minutes <= 0 || !binding || mediaSaveInFlight) return
    if (binding.permission !== 'granted') {
      await settingsService.setLastAutoMediaSave({ at: Date.now(), status: 'permission', detail: '权限未授权' })
      return
    }
    const last = await settingsService.getLastAutoMediaSave()
    const elapsed = last ? Date.now() - last.at : Number.POSITIVE_INFINITY
    if (elapsed < minutes * 60_000) return
    mediaSaveInFlight = true
    try {
      await this.saveMediaNow()
    } catch (error) {
      await settingsService.setLastAutoMediaSave({
        at: Date.now(),
        status: 'error',
        detail: error instanceof Error ? error.message : String(error),
      })
    } finally {
      mediaSaveInFlight = false
    }
  },
}

async function writeTextFile(dir: FileSystemDirectoryHandle, name: string, content: string): Promise<void> {
  const handle = await dir.getFileHandle(name, { create: true })
  const writable = await handle.createWritable()
  await writable.write(content)
  await writable.close()
}

async function writeBlobFile(dir: FileSystemDirectoryHandle, name: string, content: Blob): Promise<void> {
  const handle = await dir.getFileHandle(name, { create: true })
  const writable = await handle.createWritable()
  await writable.write(content)
  await writable.close()
}

/** 读取目录条目名（最多 limit 条）：超大目录下提前停止，返回是否被截断。 */
async function listAllFileNames(
  dir: FileSystemDirectoryHandle,
  limit: number,
): Promise<{ names: string[]; truncated: boolean }> {
  const names: string[] = []
  for await (const [name] of dir.entries()) {
    names.push(name)
    if (names.length >= limit) return { names, truncated: true }
  }
  return { names, truncated: false }
}
