// 媒体备份包（纯函数）：把 IndexedDB 里的 Blob（资料库 PDF/音频、口语录音、机考配图）
// 打成一个可下载的单文件容器。需求背景：JSON 备份按设计不含 Blob，资料可以重新导入，
// 但口语录音与写作配图无法重建，需要一个不占内存的媒体通道。
//
// 容器格式（PICTOMED v1）：
//   magic(8B ASCII "PICTOMED") + version(uint16 LE) + manifestLength(uint32 LE) + manifest(UTF-8 JSON) + 各条目原始字节
// 选自定义容器而不是 ZIP：ZIP 的每一项需要 CRC32，必须把整个 Blob 读进内存才能算；
// 这里的条目只记录偏移与长度，导出时用 Blob 拼接（浏览器按需读取），几百 MB 也不会爆内存。
// 恢复时用 slice(offset, offset + size) 取回单个 Blob，同样不整包加载。

import type { ResourceFile, ResourceKind, ResourceModule } from '@/models/library'
import type { ExamAsset, SpeakingRatings, SpeakingRecording } from '@/models/exam'
import type { SpeakingPracticeLog } from '@/models/speaking-practice'
import { partsInZone } from '@/utils/datetime'

/** 容器魔数，用于在导入时快速拒绝非本应用生成的文件。 */
export const MEDIA_PACK_MAGIC = 'PICTOMED'
export const MEDIA_PACK_VERSION = 1
/** magic(8) + version(2) + manifestLength(4)。 */
export const MEDIA_PACK_HEADER_BYTES = 14
export const MEDIA_PACK_EXTENSION = '.picto-media'
export const MEDIA_PACK_FORMAT = 'picto-media'

export type MediaPackTable = 'resourceFiles' | 'speakingRecordings' | 'examAssets' | 'speakingPracticeLogs'

type ResourceFileMeta = Omit<ResourceFile, 'id' | 'blob' | 'mimeType' | 'sizeBytes'>
type SpeakingRecordingMeta = Omit<SpeakingRecording, 'id' | 'blob'>
type ExamAssetMeta = Omit<ExamAsset, 'id' | 'blob' | 'mimeType' | 'sizeBytes'>
type SpeakingPracticeMeta = Omit<SpeakingPracticeLog, 'id' | 'blob'>

interface MediaPackItemBase {
  table: MediaPackTable
  id: string
  mimeType: string
  sizeBytes: number
  /** 相对数据区起点的字节偏移。 */
  offset: number
}

export interface ResourceFilePackItem extends MediaPackItemBase {
  table: 'resourceFiles'
  meta: ResourceFileMeta
}

export interface SpeakingRecordingPackItem extends MediaPackItemBase {
  table: 'speakingRecordings'
  meta: SpeakingRecordingMeta
}

export interface ExamAssetPackItem extends MediaPackItemBase {
  table: 'examAssets'
  meta: ExamAssetMeta
}

export interface SpeakingPracticePackItem extends MediaPackItemBase {
  table: 'speakingPracticeLogs'
  meta: SpeakingPracticeMeta
}

export type MediaPackItem = ResourceFilePackItem | SpeakingRecordingPackItem | ExamAssetPackItem | SpeakingPracticePackItem

export interface MediaPackManifest {
  format: typeof MEDIA_PACK_FORMAT
  version: typeof MEDIA_PACK_VERSION
  exportedAt: number
  /** 导出时的数据库 schemaVersion，恢复时高于当前版本直接拒绝。 */
  schemaVersion: number
  items: MediaPackItem[]
}

/** 待打包的一条媒体：meta 是该表除 id/blob/mimeType/sizeBytes 外的业务字段。 */
export interface MediaPackEntry {
  table: MediaPackTable
  id: string
  mimeType: string
  meta: ResourceFileMeta | SpeakingRecordingMeta | ExamAssetMeta | SpeakingPracticeMeta
  blob: Blob
}

/** 解析结果：manifest 与按条目取 Blob 的方法（slice 不复制整包）。 */
export interface ParsedMediaPack {
  manifest: MediaPackManifest
  blobOf(item: MediaPackItem): Blob
}

const TABLES: readonly MediaPackTable[] = ['resourceFiles', 'speakingRecordings', 'examAssets', 'speakingPracticeLogs']
const RESOURCE_KINDS: readonly ResourceKind[] = ['exam-paper', 'analysis', 'audio']
const RESOURCE_MODULES: readonly ResourceModule[] = ['listening', 'reading', 'writing', 'speaking', 'general']

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null
}

function readString(source: Record<string, unknown>, key: string, label: string): string {
  const value = source[key]
  if (typeof value !== 'string') throw new Error(`${label} 的 ${key} 不是字符串`)
  return value
}

function readNumber(source: Record<string, unknown>, key: string, label: string): number {
  const value = source[key]
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(`${label} 的 ${key} 不是数字`)
  return value
}

function readNullableNumber(source: Record<string, unknown>, key: string, label: string): number | null {
  const value = source[key]
  if (value === null || value === undefined) return null
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(`${label} 的 ${key} 既不是数字也不是 null`)
  return value
}

function readRatings(source: Record<string, unknown>, label: string): SpeakingRatings | undefined {
  const value = source.ratings
  if (value === undefined) return undefined
  if (!isRecord(value)) throw new Error(`${label} 的 ratings 不是对象`)
  return {
    fluency: readNumber(value, 'fluency', label),
    vocabulary: readNumber(value, 'vocabulary', label),
    grammar: readNumber(value, 'grammar', label),
    pronunciation: readNumber(value, 'pronunciation', label),
  }
}

/** 按表校验并复制业务字段；缺字段即报错，不把半成品写回数据库。 */
function parseMeta(table: MediaPackTable, raw: Record<string, unknown>, label: string): MediaPackItem['meta'] {
  if (table === 'resourceFiles') {
    const kind = readString(raw, 'kind', label)
    if (!RESOURCE_KINDS.includes(kind as ResourceKind)) throw new Error(`${label} 的资料类型非法：${kind}`)
    const module = readString(raw, 'module', label)
    if (!RESOURCE_MODULES.includes(module as ResourceModule)) throw new Error(`${label} 的模块非法：${module}`)
    return {
      kind: kind as ResourceKind,
      module: module as ResourceModule,
      bookNo: readNullableNumber(raw, 'bookNo', label),
      testNo: readNullableNumber(raw, 'testNo', label),
      sectionNo: readNullableNumber(raw, 'sectionNo', label),
      title: readString(raw, 'title', label),
      fileName: readString(raw, 'fileName', label),
      importedAt: readNumber(raw, 'importedAt', label),
    }
  }
  if (table === 'speakingRecordings') {
    const ratings = readRatings(raw, label)
    return {
      attemptId: readString(raw, 'attemptId', label),
      questionId: readString(raw, 'questionId', label),
      durationMs: readNumber(raw, 'durationMs', label),
      createdAt: readNumber(raw, 'createdAt', label),
      ...(ratings === undefined ? {} : { ratings }),
    }
  }
  if (table === 'speakingPracticeLogs') {
    const ratings = readRatings(raw, label)
    const part = readNumber(raw, 'part', label)
    if (part !== 1 && part !== 2 && part !== 3) throw new Error(`${label} 的 part 非法：${part}`)
    return {
      deckId: readString(raw, 'deckId', label),
      part,
      questionId: readString(raw, 'questionId', label),
      durationMs: readNumber(raw, 'durationMs', label),
      createdAt: readNumber(raw, 'createdAt', label),
      ...(ratings === undefined ? {} : { ratings }),
    }
  }
  return {
    paperId: readString(raw, 'paperId', label),
    questionId: readString(raw, 'questionId', label),
    importedAt: readNumber(raw, 'importedAt', label),
  }
}

/** 校验单条 manifest 条目：表名、id、大小、偏移必须连续且不越界。 */
function parseItem(
  value: unknown,
  expectedOffset: number,
  dataBytes: number,
): { item: MediaPackItem; nextOffset: number } {
  if (!isRecord(value)) throw new Error('媒体包条目不是对象')
  const table = readString(value, 'table', '条目')
  if (!TABLES.includes(table as MediaPackTable)) throw new Error(`媒体包含未知数据表：${table}`)
  const id = readString(value, 'id', '条目')
  if (id === '') throw new Error('媒体包条目缺少 id')
  const mimeType = readString(value, 'mimeType', `条目 ${id}`)
  const sizeBytes = value.sizeBytes
  if (typeof sizeBytes !== 'number' || !Number.isInteger(sizeBytes) || sizeBytes < 0) {
    throw new Error(`条目 ${id} 的 sizeBytes 非法`)
  }
  const offset = value.offset
  if (typeof offset !== 'number' || offset !== expectedOffset) {
    throw new Error(`条目 ${id} 的偏移不连续，媒体包可能被截断或损坏`)
  }
  if (offset + sizeBytes > dataBytes) throw new Error(`条目 ${id} 超出媒体包长度`)
  if (!isRecord(value.meta)) throw new Error(`条目 ${id} 缺少业务字段`)
  const meta = parseMeta(table as MediaPackTable, value.meta, `条目 ${id}`)
  return {
    item: { table: table as MediaPackTable, id, mimeType, sizeBytes, offset, meta } as MediaPackItem,
    nextOffset: offset + sizeBytes,
  }
}

/** 校验 manifest 整体结构；条目偏移必须首尾相接，尾部不允许有多余字节。 */
function parseManifest(raw: unknown, dataBytes: number): MediaPackManifest {
  if (!isRecord(raw)) throw new Error('媒体包 manifest 不是对象')
  if (raw.format !== MEDIA_PACK_FORMAT) throw new Error('不是 Picto 媒体备份包')
  if (raw.version !== MEDIA_PACK_VERSION) throw new Error(`媒体包版本不支持：${String(raw.version)}`)
  const exportedAt = readNumber(raw, 'exportedAt', '媒体包')
  const schemaVersion = readNumber(raw, 'schemaVersion', '媒体包')
  if (!Array.isArray(raw.items)) throw new Error('媒体包缺少条目列表')
  let offset = 0
  const seen = new Set<string>()
  const items: MediaPackItem[] = []
  for (const value of raw.items) {
    const parsed = parseItem(value, offset, dataBytes)
    const key = `${parsed.item.table}:${parsed.item.id}`
    if (seen.has(key)) throw new Error(`媒体包条目重复：${key}`)
    seen.add(key)
    items.push(parsed.item)
    offset = parsed.nextOffset
  }
  if (offset !== dataBytes) throw new Error('媒体包尾部有多余字节，可能已损坏')
  return { format: MEDIA_PACK_FORMAT, version: MEDIA_PACK_VERSION, exportedAt, schemaVersion, items }
}

/**
 * 生成媒体包。返回的 Blob 由头部、manifest 与各条目 Blob 直接拼接，
 * 不读取任何条目内容，因此内存占用与总大小无关。
 */
export function buildMediaPack(entries: MediaPackEntry[], schemaVersion: number, exportedAt: number): Blob {
  let offset = 0
  const items = entries.map((entry) => {
    const item = {
      table: entry.table,
      id: entry.id,
      mimeType: entry.mimeType,
      sizeBytes: entry.blob.size,
      offset,
      meta: entry.meta,
    } as MediaPackItem
    offset += entry.blob.size
    return item
  })
  const manifest: MediaPackManifest = {
    format: MEDIA_PACK_FORMAT,
    version: MEDIA_PACK_VERSION,
    exportedAt,
    schemaVersion,
    items,
  }
  const manifestBytes = new TextEncoder().encode(JSON.stringify(manifest))
  const header = new Uint8Array(MEDIA_PACK_HEADER_BYTES)
  header.set(new TextEncoder().encode(MEDIA_PACK_MAGIC), 0)
  const view = new DataView(header.buffer)
  view.setUint16(8, MEDIA_PACK_VERSION, true)
  view.setUint32(10, manifestBytes.byteLength, true)
  return new Blob([header, manifestBytes, ...entries.map((entry) => entry.blob)], {
    type: 'application/octet-stream',
  })
}

/** 媒体包文件名：业务时区时间戳，按名称排序即按导出时间排序。 */
export function buildMediaPackFileName(ts: number): string {
  const parts = partsInZone(ts)
  const pad = (value: number): string => String(value).padStart(2, '0')
  return `picto-media-${parts.year}${pad(parts.month)}${pad(parts.day)}-${pad(parts.hour)}${pad(parts.minute)}${pad(parts.second)}${MEDIA_PACK_EXTENSION}`
}

/** 解析媒体包头部与 manifest；格式不对直接报错，不返回半成品。 */
export async function parseMediaPack(file: Blob): Promise<ParsedMediaPack> {
  if (file.size < MEDIA_PACK_HEADER_BYTES) throw new Error('文件太小，不是有效的媒体备份包')
  const headerBuffer = await file.slice(0, MEDIA_PACK_HEADER_BYTES).arrayBuffer()
  const header = new Uint8Array(headerBuffer)
  const magic = new TextDecoder().decode(header.slice(0, 8))
  if (magic !== MEDIA_PACK_MAGIC) throw new Error('不是 Picto 媒体备份包（文件头不匹配）')
  const view = new DataView(headerBuffer)
  const version = view.getUint16(8, true)
  if (version !== MEDIA_PACK_VERSION) throw new Error(`媒体包版本不支持：${version}`)
  const manifestLength = view.getUint32(10, true)
  const dataStart = MEDIA_PACK_HEADER_BYTES + manifestLength
  if (manifestLength <= 0 || dataStart > file.size) throw new Error('媒体包 manifest 长度非法')
  const manifestBuffer = await file.slice(MEDIA_PACK_HEADER_BYTES, dataStart).arrayBuffer()
  let raw: unknown
  try {
    raw = JSON.parse(new TextDecoder().decode(manifestBuffer))
  } catch {
    throw new Error('媒体包 manifest 不是合法 JSON')
  }
  const manifest = parseManifest(raw, file.size - dataStart)
  return {
    manifest,
    blobOf(item: MediaPackItem): Blob {
      return file.slice(dataStart + item.offset, dataStart + item.offset + item.sizeBytes, item.mimeType)
    },
  }
}
