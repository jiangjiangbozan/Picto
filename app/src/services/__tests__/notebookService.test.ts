// 生词本服务测试：添加自动关联、幂等防重、手动关联/解除、删除、加入复习计划建卡。
// fake-indexeddb 提供真实 IndexedDB 运行时，Dexie 为真实依赖。
import 'fake-indexeddb/auto'
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { database } from '@/db/database'
import type { Entry } from '@/models/word-pack'
import { ensurePack } from '@/packs/environment-60'
import { notebookService } from '@/services/notebookService'

// 词库整体替换后旧词条（es-*）已不存在，样例词条改为从当前词包取首条，保持「真实词包关联」语义。
// 词包按需加载（D44）：样例在 beforeAll 中加载后赋值。
let SAMPLE: Entry
beforeAll(async () => {
  SAMPLE = (await ensurePack()).entries[0]!
})

beforeEach(async () => {
  await database.delete()
  await database.open()
})

afterEach(async () => {
  await database.delete()
})

describe('添加条目', () => {
  it('原词命中词包时自动关联 entryId，原文保留用户输入', async () => {
    const entry = SAMPLE
    const added = await notebookService.add({
      originalText: `  ${entry.lemma.toUpperCase()} `,
      source: 'manual',
      context: entry.example,
    })
    expect(added.entryId).toBe(entry.id)
    // 匹配只用于关联，原文按用户输入保留（仅去首尾空格）。
    expect(added.originalText).toBe(entry.lemma.toUpperCase())
  })

  it('短语保留原文，entryId 留空', async () => {
    const added = await notebookService.add({ originalText: 'coral reef ecosystem', source: 'external' })
    expect(added.entryId).toBeUndefined()
    expect(added.originalText).toBe('coral reef ecosystem')
  })

  it('幂等：同一关联词条重复添加返回既有条目', async () => {
    const first = await notebookService.add({ originalText: 'ecosystem', source: 'manual' })
    const second = await notebookService.add({ originalText: ' Ecosystem ', source: 'dictation' })
    expect(second.id).toBe(first.id)
    expect(await database.notebook.count()).toBe(1)
  })

  it('幂等：无关联条目按标准化原文防重', async () => {
    const first = await notebookService.add({ originalText: 'carbon footprint', source: 'reading' })
    const second = await notebookService.add({ originalText: '  carbon  footprint ', source: 'reading' })
    expect(second.id).toBe(first.id)
    expect(await database.notebook.count()).toBe(1)
  })
})

describe('关联与复习计划', () => {
  it('手动关联：精确匹配成功写入 entryId，失败返回 undefined', async () => {
    const added = await notebookService.add({ originalText: 'no-match-phrase', source: 'manual' })
    expect(added.entryId).toBeUndefined()

    const matched = await notebookService.associateByLemma(added.id, SAMPLE.lemma.toUpperCase())
    expect(matched?.id).toBe(SAMPLE.id)
    expect((await database.notebook.get(added.id))?.entryId).toBe(SAMPLE.id)

    const unmatched = await notebookService.associateByLemma(added.id, 'still no match')
    expect(unmatched).toBeUndefined()
  })

  it('解除关联保留原文本', async () => {
    const added = await notebookService.add({ originalText: 'ecosystem', source: 'manual' })
    await notebookService.unassociate(added.id)
    const updated = await database.notebook.get(added.id)
    expect(updated?.entryId).toBeUndefined()
    expect(updated?.originalText).toBe('ecosystem')
  })

  it('加入复习计划：建立 new 卡片且幂等，不覆盖已有卡片', async () => {
    const entryId = SAMPLE.id
    expect(await notebookService.isInStudyPlan(entryId)).toBe(false)

    await notebookService.addToStudyPlan(entryId)
    const card = await database.cards.get(entryId)
    expect(card?.state).toBe('new')
    expect(await notebookService.isInStudyPlan(entryId)).toBe(true)

    // 已有卡片时不覆盖：改成 learning 后再次调用保持不变。
    await database.cards.update(entryId, { state: 'learning', dueAt: Date.now() })
    await notebookService.addToStudyPlan(entryId)
    expect((await database.cards.get(entryId))?.state).toBe('learning')
  })

  it('删除条目', async () => {
    const added = await notebookService.add({ originalText: 'ecosystem', source: 'manual' })
    await notebookService.remove(added.id)
    expect(await database.notebook.count()).toBe(0)
  })
})
