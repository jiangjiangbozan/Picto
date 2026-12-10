// 资料库自动同步：绑定用户本地资料文件夹（File System Access API），
// 应用启动时若授权有效即自动增量导入新增文件；浏览器安全模型要求首次绑定必须由用户点击授权，
// 之后的每次启动（权限为 granted 时）都会静默把新文件导入资料库。
import { scanResources } from '@/core/libraryScan'
import type { ScannedResource } from '@/models/library'
import { libraryService, type ImportOutcome } from '@/services/libraryService'
import { settingsService } from '@/services/settingsService'

export type LibrarySyncStatus = 'idle' | 'syncing' | 'ok' | 'permission' | 'error' | 'unsupported'

export interface LibrarySyncResult {
  status: LibrarySyncStatus
  message: string
  outcome?: ImportOutcome
}

/** 递归收集目录下全部文件（上限保护：5000 个文件后停止）。 */
async function collectFiles(dir: FileSystemDirectoryHandle, prefix: string, out: Array<{ file: File; path: string }>): Promise<void> {
  if (out.length >= 5000) return
  for await (const entry of dir.values()) {
    if (out.length >= 5000) return
    const entryHandle = entry as { kind: 'file' | 'directory'; name: string }
    const path = prefix ? `${prefix}/${entryHandle.name}` : entryHandle.name
    if (entryHandle.kind === 'file') {
      const handle = entry as FileSystemFileHandle
      const file = await handle.getFile()
      out.push({ file, path })
    } else if (entryHandle.kind === 'directory') {
      await collectFiles(entry as FileSystemDirectoryHandle, path, out)
    }
  }
}

export const librarySyncService = {
  /** 当前绑定的资料文件夹句柄（未绑定返回 undefined）。 */
  async getBinding(): Promise<FileSystemDirectoryHandle | undefined> {
    return settingsService.getLibraryFolderBinding()
  },

  /** 用户点击授权：弹出目录选择器并保存句柄，随后立即同步一次。 */
  async bindAndSync(onProgress?: (message: string) => void): Promise<LibrarySyncResult> {
    if (typeof window === 'undefined' || !('showDirectoryPicker' in window)) {
      return { status: 'unsupported', message: '当前浏览器不支持文件夹访问（需要 Chrome / Edge）' }
    }
    let dir: FileSystemDirectoryHandle
    try {
      dir = await window.showDirectoryPicker({ id: 'picto-library', mode: 'read' })
    } catch {
      return { status: 'permission', message: '已取消选择' }
    }
    await settingsService.setLibraryFolderBinding(dir)
    return this.syncFromHandle(dir, onProgress)
  },

  /** 从已绑定句柄增量同步：扫描 → 归类 → 跳过已入库 → 导入新文件。 */
  async syncFromHandle(dir: FileSystemDirectoryHandle, onProgress?: (message: string) => void): Promise<LibrarySyncResult> {
    try {
      onProgress?.('正在扫描资料文件夹…')
      const collected: Array<{ file: File; path: string }> = []
      await collectFiles(dir, '', collected)
      if (collected.length === 0) {
        return { status: 'ok', message: '文件夹为空，没有需要导入的文件' }
      }
      // 构造带 relativePath 的 File（scanResources 依赖目录路径识别册号）。
      const files = collected.map(({ file, path }) => {
        const wrapped = new File([file], file.name, { type: file.type, lastModified: file.lastModified })
        Object.defineProperty(wrapped, 'webkitRelativePath', { value: path })
        return wrapped
      })
      const scanned = scanResources(files)
      const usable = scanned.filter((item: ScannedResource) => item.recognized && item.file.size <= 150 * 1024 * 1024)
      const existing = await libraryService.existingDuplicateKeys()
      const fresh = usable.filter((item) => {
        const key = `${item.bookNo ?? 'na'}|${item.file.name}|${item.file.size}`
        return !existing.has(key)
      })
      if (fresh.length === 0) {
        return { status: 'ok', message: '资料已是最新：没有新增文件需要导入' }
      }
      onProgress?.(`发现 ${fresh.length} 个新文件，开始导入…`)
      const outcome = await libraryService.importResources(fresh, existing, (progress) => {
        onProgress?.(`导入中 ${progress.imported}/${progress.total}：${progress.currentTitle}`)
      })
      return {
        status: 'ok',
        message: `同步完成：新导入 ${outcome.importedCount} 个 · 跳过重复 ${outcome.skippedCount} 个 · 失败 ${outcome.failed.length} 个`,
        outcome,
      }
    } catch (error) {
      return {
        status: 'error',
        message: error instanceof Error ? `同步失败：${error.message}` : '同步失败',
      }
    }
  },

  /** 应用挂载时自动同步：仅当已绑定且权限为 granted（无需用户手势）时后台执行。 */
  async autoSyncIfGranted(onProgress?: (message: string) => void): Promise<LibrarySyncResult | null> {
    if (typeof window === 'undefined' || !('showDirectoryPicker' in window)) return null
    const binding = await this.getBinding()
    if (!binding) return null
    const permission = await binding.queryPermission({ mode: 'read' })
    if (permission !== 'granted') return null
    return this.syncFromHandle(binding, onProgress)
  },

  /** 解除绑定。 */
  async unbind(): Promise<void> {
    await settingsService.clearLibraryFolderBinding()
  },
}
