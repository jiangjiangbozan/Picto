import { describe, expect, it } from 'vitest'
import {
  MEDIA_PACK_EXTENSION,
  MEDIA_PACK_FORMAT,
  buildMediaPack,
  buildMediaPackFileName,
  parseMediaPack,
  type MediaPackEntry,
} from '@/core/mediaPack'

const RESOURCE_ENTRY: MediaPackEntry = {
  table: 'resourceFiles',
  id: 'res-1',
  mimeType: 'application/pdf',
  meta: {
    kind: 'exam-paper',
    module: 'reading',
    bookNo: 19,
    testNo: 2,
    sectionNo: null,
    title: '剑19 Test 2 阅读',
    fileName: 'c19-t2-reading.pdf',
    importedAt: 1_766_000_000_000,
  },
  blob: new Blob(['PDF-BYTES']),
}

const SPEAKING_ENTRY: MediaPackEntry = {
  table: 'speakingRecordings',
  id: 'rec-1',
  mimeType: 'audio/webm',
  meta: {
    attemptId: 'attempt-1',
    questionId: 'q-11',
    durationMs: 62_000,
    createdAt: 1_766_000_000_000,
  },
  blob: new Blob(['WEBM-BYTES']),
}

const ASSET_ENTRY: MediaPackEntry = {
  table: 'examAssets',
  id: 'img-1',
  mimeType: 'image/png',
  meta: { paperId: 'c19-t2', questionId: 'q-53', importedAt: 1_766_000_000_000 },
  blob: new Blob(['PNG-BYTES']),
}

/** 手工拼一个容器，用于构造「结构被破坏」的坏包。 */
function craftPack(manifest: unknown, blobs: Blob[]): Blob {
  const manifestBytes = new TextEncoder().encode(JSON.stringify(manifest))
  const header = new Uint8Array(14)
  header.set(new TextEncoder().encode('PICTOMED'), 0)
  const view = new DataView(header.buffer)
  view.setUint16(8, 1, true)
  view.setUint32(10, manifestBytes.byteLength, true)
  return new Blob([header, manifestBytes, ...blobs])
}

describe('媒体备份包容器', () => {
  it('三类媒体往返后 manifest 与字节都保持一致', async () => {
    const pack = buildMediaPack([RESOURCE_ENTRY, SPEAKING_ENTRY, ASSET_ENTRY], 9, 1_766_000_000_000)
    const parsed = await parseMediaPack(pack)

    expect(parsed.manifest.format).toBe(MEDIA_PACK_FORMAT)
    expect(parsed.manifest.schemaVersion).toBe(9)
    expect(parsed.manifest.items.map((item) => item.table)).toEqual([
      'resourceFiles',
      'speakingRecordings',
      'examAssets',
    ])
    expect(parsed.manifest.items.map((item) => item.offset)).toEqual([0, 9, 19])

    const [resource, speaking, asset] = parsed.manifest.items
    expect(await parsed.blobOf(resource!).text()).toBe('PDF-BYTES')
    expect(await parsed.blobOf(speaking!).text()).toBe('WEBM-BYTES')
    expect(await parsed.blobOf(asset!).text()).toBe('PNG-BYTES')
    expect(parsed.blobOf(asset!).type).toBe('image/png')
  })

  it('空媒体也能生成并解析（导出时没有资料/录音/配图）', async () => {
    const parsed = await parseMediaPack(buildMediaPack([], 9, 1_766_000_000_000))
    expect(parsed.manifest.items).toEqual([])
  })

  it('业务时区的时间戳文件名', () => {
    expect(buildMediaPackFileName(1_766_000_000_000)).toMatch(
      new RegExp(`^picto-media-\\d{8}-\\d{6}\\${MEDIA_PACK_EXTENSION}$`),
    )
  })

  it('拒绝魔数不匹配的文件', async () => {
    const pack = buildMediaPack([RESOURCE_ENTRY], 9, 1_766_000_000_000)
    const broken = new Blob([new Uint8Array([1, 2, 3]), await pack.slice(3).arrayBuffer()])
    await expect(parseMediaPack(broken)).rejects.toThrow('文件头不匹配')
  })

  it('拒绝尾部被截断的包（条目偏移必须首尾相接）', async () => {
    const pack = buildMediaPack([RESOURCE_ENTRY], 9, 1_766_000_000_000)
    const truncated = pack.slice(0, pack.size - 2)
    await expect(parseMediaPack(truncated)).rejects.toThrow('超出媒体包长度')
  })

  it('拒绝尾部多出字节的包', async () => {
    const pack = buildMediaPack([RESOURCE_ENTRY], 9, 1_766_000_000_000)
    const extended = new Blob([pack, new Blob(['TAIL'])])
    await expect(parseMediaPack(extended)).rejects.toThrow('尾部有多余字节')
  })

  it('拒绝重复条目与未知数据表', async () => {
    const item = {
      table: 'resourceFiles',
      id: 'res-1',
      mimeType: 'application/pdf',
      sizeBytes: 1,
      offset: 0,
      meta: RESOURCE_ENTRY.meta,
    }
    const duplicate = craftPack(
      {
        format: MEDIA_PACK_FORMAT,
        version: 1,
        exportedAt: 1,
        schemaVersion: 9,
        items: [item, { ...item, offset: 1 }],
      },
      [new Blob(['a']), new Blob(['b'])],
    )
    await expect(parseMediaPack(duplicate)).rejects.toThrow('条目重复')

    const unknownTable = craftPack(
      { format: MEDIA_PACK_FORMAT, version: 1, exportedAt: 1, schemaVersion: 9, items: [{ ...item, table: 'users' }] },
      [new Blob(['a'])],
    )
    await expect(parseMediaPack(unknownTable)).rejects.toThrow('未知数据表')
  })
})
