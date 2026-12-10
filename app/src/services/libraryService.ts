// 资料库服务：批量导入（分批事务 + 进度回调 + 配额预检）、列表、删除、Blob 读取。
// Blob 直接入 IndexedDB（schema v7 resourceFiles）；音频可达 GB 级，
// 每批写 1 个大文件并在批间让出主线程，保证进度条流畅与页面不卡死。
import { database } from '@/db/database'
import { resourceTitleOf } from '@/core/libraryScan'
import type { ResourceFile, ResourceFileMeta, ResourceKind, ScannedResource } from '@/models/library'

/** 单个文件超过该值（150MB）时拒绝导入（IndexedDB 单条记录过大容易触发配额与性能问题）。 */
export const MAX_RESOURCE_FILE_BYTES = 150 * 1024 * 1024

export interface QuotaCheck {
  ok: boolean
  message?: string
  usageBytes: number | null
  quotaBytes: number | null
  neededBytes: number
}

export interface ImportProgress {
  imported: number
  total: number
  currentTitle: string
  importedBytes: number
  totalBytes: number
}

export interface ImportOutcome {
  importedCount: number
  skippedCount: number
  failed: Array<{ title: string; reason: string }>
}

function toMeta(row: ResourceFile): ResourceFileMeta {
  const { blob: _blob, ...meta } = row
  return meta
}

export const libraryService = {
  /** 配额预检：剩余配额不足待导入总量时给明确提示（仍允许部分导入，由 UI 决定）。 */
  async checkQuota(neededBytes: number): Promise<QuotaCheck> {
    let usageBytes: number | null = null
    let quotaBytes: number | null = null
    if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
      const estimate = await navigator.storage.estimate()
      usageBytes = estimate.usage ?? null
      quotaBytes = estimate.quota ?? null
    }
    if (quotaBytes !== null && usageBytes !== null) {
      const remaining = quotaBytes - usageBytes
      if (neededBytes > remaining) {
        return {
          ok: false,
          message: `待导入约 ${(neededBytes / 1e9).toFixed(2)}GB，但剩余配额约 ${(remaining / 1e9).toFixed(2)}GB；请清理系统磁盘空间或分批导入`,
          usageBytes,
          quotaBytes,
          neededBytes,
        }
      }
    }
    return { ok: true, usageBytes, quotaBytes, neededBytes }
  },

  /**
   * 批量导入勾选的资源。逐文件事务写入（大文件批间让出主线程），
   * 同 id 重复导入（按去重键已查过）跳过；单文件失败不中断整批。
   */
  async importResources(
    items: ScannedResource[],
    existingKeys: Set<string>,
    onProgress?: (progress: ImportProgress) => void,
  ): Promise<ImportOutcome> {
    const outcome: ImportOutcome = { importedCount: 0, skippedCount: 0, failed: [] }
    const totalBytes = items.reduce((sum, item) => sum + item.file.size, 0)
    let importedBytes = 0

    for (let index = 0; index < items.length; index += 1) {
      const item = items[index]
      if (!item) continue
      const title = resourceTitleOf(item)
      onProgress?.({
        imported: outcome.importedCount,
        total: items.length,
        currentTitle: title,
        importedBytes,
        totalBytes,
      })

      const key = duplicateKeyOf(item)
      if (existingKeys.has(key)) {
        outcome.skippedCount += 1
        importedBytes += item.file.size
        continue
      }
      if (item.file.size > MAX_RESOURCE_FILE_BYTES) {
        outcome.failed.push({ title, reason: `文件超过单文件上限 ${Math.round(MAX_RESOURCE_FILE_BYTES / 1e6)}MB` })
        continue
      }

      try {
        const blob = await item.file.arrayBuffer()
        const row: ResourceFile = {
          id: crypto.randomUUID(),
          kind: item.kind,
          bookNo: item.bookNo,
          module: item.module,
          testNo: item.testNo,
          sectionNo: item.sectionNo,
          title,
          fileName: item.file.name,
          mimeType: item.file.type || 'application/octet-stream',
          sizeBytes: item.file.size,
          blob: new Blob([blob], { type: item.file.type || 'application/octet-stream' }),
          importedAt: Date.now(),
        }
        await database.resourceFiles.put(row)
        outcome.importedCount += 1
        existingKeys.add(key)
        importedBytes += item.file.size
        // 批间让出主线程：写库是同步 IO 阻塞点，下一个宏任务再继续。
        await new Promise((resolve) => setTimeout(resolve, 0))
      } catch (error) {
        outcome.failed.push({
          title,
          reason: error instanceof Error ? error.message : '写入失败（可能是存储配额不足）',
        })
      }
    }

    onProgress?.({
      imported: outcome.importedCount,
      total: items.length,
      currentTitle: '',
      importedBytes,
      totalBytes,
    })
    return outcome
  },

  /** 全部资料元数据（不含 Blob），按册号升序、册内按 kind/标题排序。 */
  async listResources(): Promise<ResourceFileMeta[]> {
    const rows = await database.resourceFiles.toArray()
    return rows
      .map(toMeta)
      .sort(
        (left, right) =>
          (left.bookNo ?? 99) - (right.bookNo ?? 99) ||
          left.kind.localeCompare(right.kind) ||
          left.title.localeCompare(right.title, 'zh-Hans-CN'),
      )
  },

  /** 已存在的去重键集合（供导入预览默认去勾选）。 */
  async existingDuplicateKeys(): Promise<Set<string>> {
    const rows = await database.resourceFiles.toArray()
    return new Set(rows.map((row) => `${row.bookNo ?? 'na'}|${row.fileName}|${row.sizeBytes}`))
  },

  /** 读取单个资料（含 Blob），不存在返回 undefined。 */
  async getResource(id: string): Promise<ResourceFile | undefined> {
    return database.resourceFiles.get(id)
  },

  /** 删除单条资料。 */
  async removeResource(id: string): Promise<void> {
    await database.resourceFiles.delete(id)
  },

  /** 清空某类型资料（列表页快捷操作）。 */
  async removeByKind(kind: ResourceKind): Promise<number> {
    const count = await database.resourceFiles.where('kind').equals(kind).count()
    await database.resourceFiles.where('kind').equals(kind).delete()
    return count
  },
}

/** 与 core/libraryScan.duplicateKey 同口径的落库键（fileName 而非 title）。 */
function duplicateKeyOf(item: ScannedResource): string {
  return `${item.bookNo ?? 'na'}|${item.file.name}|${item.file.size}`
}
