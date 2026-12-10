// 媒体备份服务：把 IndexedDB 里的 Blob 表导出成单个 .picto-media 容器，或从容器恢复。
// JSON 备份按设计不含 Blob（体积与可传输性），但口语录音与写作配图无法从任何来源重建，
// 因此提供独立的媒体通道：资料库 PDF/音频、口语录音、机考配图一次打包。
// 容器只记录偏移，导出/恢复都用 Blob.slice，不会把整包读进内存（见 core/mediaPack）。
import { database } from '@/db/database'
import {
  buildMediaPack,
  buildMediaPackFileName,
  parseMediaPack,
  type MediaPackEntry,
  type MediaPackTable,
} from '@/core/mediaPack'
import { CURRENT_SCHEMA_VERSION } from '@/services/backupService'
import { downloadBlob } from '@/utils/download'

export interface MediaBackupSummary {
  resourceFiles: number
  speakingRecordings: number
  examAssets: number
  speakingPracticeLogs: number
  totalBytes: number
}

export interface MediaRestoreResult {
  resourceFiles: number
  speakingRecordings: number
  examAssets: number
  speakingPracticeLogs: number
}

/** 单表统计：逐条遍历只累加大小，不把 Blob 内容读进内存。 */
async function countRows(table: MediaPackTable): Promise<{ count: number; bytes: number }> {
  let count = 0
  let bytes = 0
  if (table === 'resourceFiles') {
    await database.resourceFiles.each((row) => {
      count += 1
      bytes += row.sizeBytes
    })
  } else if (table === 'speakingRecordings') {
    await database.speakingRecordings.each((row) => {
      count += 1
      bytes += row.blob.size
    })
  } else if (table === 'speakingPracticeLogs') {
    await database.speakingPracticeLogs.each((row) => {
      count += 1
      bytes += row.blob.size
    })
  } else {
    await database.examAssets.each((row) => {
      count += 1
      bytes += row.sizeBytes
    })
  }
  return { count, bytes }
}

export interface MediaPackBuild {
  blob: Blob
  count: number
}

export const mediaBackupService = {
  /** 统计三类媒体的条数与总字节，供设置页展示与导出前确认。 */
  async summarize(): Promise<MediaBackupSummary> {
    const [resources, recordings, assets, practice] = await Promise.all([
      countRows('resourceFiles'),
      countRows('speakingRecordings'),
      countRows('examAssets'),
      countRows('speakingPracticeLogs'),
    ])
    return {
      resourceFiles: resources.count,
      speakingRecordings: recordings.count,
      examAssets: assets.count,
      speakingPracticeLogs: practice.count,
      totalBytes: resources.bytes + recordings.bytes + assets.bytes + practice.bytes,
    }
  },

  /** 打包全部媒体并返回 Blob（不触发下载）：供手动导出与文件夹自动媒体备份共用。 */
  async buildPack(now: number): Promise<MediaPackBuild> {
    const entries: MediaPackEntry[] = []
    await database.resourceFiles.each((row) => {
      entries.push({
        table: 'resourceFiles',
        id: row.id,
        mimeType: row.mimeType,
        blob: row.blob,
        meta: {
          kind: row.kind,
          module: row.module,
          bookNo: row.bookNo,
          testNo: row.testNo,
          sectionNo: row.sectionNo,
          title: row.title,
          fileName: row.fileName,
          importedAt: row.importedAt,
        },
      })
    })
    await database.speakingRecordings.each((row) => {
      entries.push({
        table: 'speakingRecordings',
        id: row.id,
        mimeType: row.blob.type || 'audio/webm',
        blob: row.blob,
        meta: {
          attemptId: row.attemptId,
          questionId: row.questionId,
          durationMs: row.durationMs,
          createdAt: row.createdAt,
          ...(row.ratings === undefined ? {} : { ratings: row.ratings }),
        },
      })
    })
    await database.examAssets.each((row) => {
      entries.push({
        table: 'examAssets',
        id: row.id,
        mimeType: row.mimeType,
        blob: row.blob,
        meta: {
          paperId: row.paperId,
          questionId: row.questionId,
          importedAt: row.importedAt,
        },
      })
    })
    await database.speakingPracticeLogs.each((row) => {
      entries.push({
        table: 'speakingPracticeLogs',
        id: row.id,
        mimeType: row.blob.type || 'audio/webm',
        blob: row.blob,
        meta: {
          deckId: row.deckId,
          part: row.part,
          questionId: row.questionId,
          durationMs: row.durationMs,
          createdAt: row.createdAt,
          ...(row.ratings === undefined ? {} : { ratings: row.ratings }),
        },
      })
    })
    if (entries.length === 0) return { blob: new Blob(), count: 0 }
    return { blob: buildMediaPack(entries, CURRENT_SCHEMA_VERSION, now), count: entries.length }
  },

  /** 打包全部媒体并触发下载。返回打包的条数（0 条时调用方应提示无内容）。 */
  async exportAndDownload(now: number): Promise<number> {
    const { blob, count } = await this.buildPack(now)
    if (count === 0) return 0
    downloadBlob(blob, buildMediaPackFileName(now))
    return count
  },

  /**
   * 从媒体包恢复：按主键 upsert，同 id 覆盖为包内版本；包内没有的记录保持不变。
   * 版本高于当前 schema 时直接拒绝，避免写入本版本读不懂的字段。
   */
  async restore(file: Blob): Promise<MediaRestoreResult> {
    const parsed = await parseMediaPack(file)
    if (parsed.manifest.schemaVersion > CURRENT_SCHEMA_VERSION) {
      throw new Error(
        `媒体包来自更高版本（v${parsed.manifest.schemaVersion}），当前仅支持 ≤ v${CURRENT_SCHEMA_VERSION}`,
      )
    }
    const result: MediaRestoreResult = { resourceFiles: 0, speakingRecordings: 0, examAssets: 0, speakingPracticeLogs: 0 }
    for (const item of parsed.manifest.items) {
      const blob = parsed.blobOf(item)
      if (item.table === 'resourceFiles') {
        await database.resourceFiles.put({
          id: item.id,
          kind: item.meta.kind,
          module: item.meta.module,
          bookNo: item.meta.bookNo,
          testNo: item.meta.testNo,
          sectionNo: item.meta.sectionNo,
          title: item.meta.title,
          fileName: item.meta.fileName,
          mimeType: item.mimeType,
          sizeBytes: item.sizeBytes,
          blob,
          importedAt: item.meta.importedAt,
        })
        result.resourceFiles += 1
      } else if (item.table === 'speakingRecordings') {
        await database.speakingRecordings.put({
          id: item.id,
          attemptId: item.meta.attemptId,
          questionId: item.meta.questionId,
          blob,
          durationMs: item.meta.durationMs,
          createdAt: item.meta.createdAt,
          ...(item.meta.ratings === undefined ? {} : { ratings: item.meta.ratings }),
        })
        result.speakingRecordings += 1
      } else if (item.table === 'speakingPracticeLogs') {
        await database.speakingPracticeLogs.put({
          id: item.id,
          deckId: item.meta.deckId,
          part: item.meta.part as 1 | 2 | 3,
          questionId: item.meta.questionId,
          blob,
          durationMs: item.meta.durationMs,
          createdAt: item.meta.createdAt,
          ...(item.meta.ratings === undefined ? {} : { ratings: item.meta.ratings }),
        })
        result.speakingPracticeLogs += 1
      } else {
        await database.examAssets.put({
          id: item.id,
          paperId: item.meta.paperId,
          questionId: item.meta.questionId,
          mimeType: item.mimeType,
          sizeBytes: item.sizeBytes,
          blob,
          importedAt: item.meta.importedAt,
        })
        result.examAssets += 1
      }
    }
    return result
  },
}
