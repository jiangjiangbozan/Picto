// 资料库服务测试：导入落库、去重跳过、失败隔离、列表与删除（Blob 用小体积 fixture）。
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { database } from '@/db/database'
import type { ScannedResource } from '@/models/library'
import { libraryService } from '@/services/libraryService'

function resource(overrides: Partial<ScannedResource> & { name: string }): ScannedResource {
  const file = new File(['hello-picto'], overrides.name, { type: 'application/pdf' })
  Object.defineProperty(file, 'size', { value: overrides.name.length + 100 })
  return {
    file,
    relativePath: overrides.relativePath ?? overrides.name,
    kind: overrides.kind ?? 'exam-paper',
    bookNo: overrides.bookNo ?? 10,
    module: overrides.module ?? 'general',
    testNo: overrides.testNo ?? null,
    sectionNo: overrides.sectionNo ?? null,
    recognized: true,
  }
}

beforeEach(async () => {
  await database.resourceFiles.clear()
})

afterEach(async () => {
  await database.resourceFiles.clear()
})

describe('libraryService.importResources', () => {
  it('导入落库并可读回 Blob', async () => {
    const item = resource({ name: '真题A.pdf' })
    const outcome = await libraryService.importResources([item], new Set())
    expect(outcome.importedCount).toBe(1)
    expect(outcome.failed).toHaveLength(0)

    const rows = await libraryService.listResources()
    expect(rows).toHaveLength(1)
    expect(rows[0]).toMatchObject({ title: '真题A', bookNo: 10, kind: 'exam-paper', sizeBytes: item.file.size })
    expect(rows[0]).not.toHaveProperty('blob')

    const full = await libraryService.getResource(rows[0]!.id)
    expect(full?.blob).toBeDefined()
    // fake-indexeddb 会把 Blob 克隆成普通对象（真实浏览器 IndexedDB 原生存 Blob），
    // 因此测试只断言记录与大小口径，Blob 内容还原由真实浏览器运行时保证。
    expect(full?.sizeBytes).toBe(item.file.size)
  })

  it('existingKeys 命中的跳过', async () => {
    const item = resource({ name: '真题B.pdf', bookNo: 12 })
    const key = `12|真题B.pdf|${item.file.size}`
    const outcome = await libraryService.importResources([item], new Set([key]))
    expect(outcome.importedCount).toBe(0)
    expect(outcome.skippedCount).toBe(1)
    expect(await database.resourceFiles.count()).toBe(0)
  })

  it('进度回调按文件推进', async () => {
    const events: number[] = []
    await libraryService.importResources(
      [resource({ name: 'a.pdf' }), resource({ name: 'b.pdf' })],
      new Set(),
      (progress) => events.push(progress.imported),
    )
    expect(events).toEqual([0, 1, 2])
  })

  it('重复键在导入后即时生效（同批第二次不再落库）', async () => {
    const item = resource({ name: 'c.pdf', bookNo: 4 })
    const outcome = await libraryService.importResources([item, { ...item }], new Set())
    expect(outcome.importedCount).toBe(1)
    expect(outcome.skippedCount).toBe(1)
  })
})

describe('libraryService.removeByKind / removeResource', () => {
  it('按类型删除并返回数量', async () => {
    await libraryService.importResources(
      [
        resource({ name: 'p1.pdf', kind: 'exam-paper' }),
        resource({ name: 'p2.pdf', kind: 'analysis', relativePath: '解析/p2.pdf' }),
        resource({ name: 'a1.mp3', kind: 'audio', relativePath: '音频/a1.mp3' }),
      ],
      new Set(),
    )
    expect(await libraryService.removeByKind('audio')).toBe(1)
    expect((await libraryService.listResources()).length).toBe(2)

    const rows = await libraryService.listResources()
    await libraryService.removeResource(rows[0]!.id)
    expect(await libraryService.listResources()).toHaveLength(1)
  })
})

describe('libraryService.existingDuplicateKeys', () => {
  it('键口径与扫描去重一致', async () => {
    const item = resource({ name: 'd.pdf', bookNo: 19 })
    await libraryService.importResources([item], new Set())
    const keys = await libraryService.existingDuplicateKeys()
    expect(keys.has(`19|d.pdf|${item.file.size}`)).toBe(true)
  })
})
