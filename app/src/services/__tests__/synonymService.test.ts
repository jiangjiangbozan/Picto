// 同义替换服务单测：自制组编号、entryId 关联、批量去重与静态组已知列表。
import 'fake-indexeddb/auto'
import { afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { database } from '@/db/database'
import { ensurePack } from '@/packs/environment-60'
import { synonymService } from '@/services/synonymService'
import type { SynonymCustomGroup, SynonymGroup } from '@/models/synonym'

function input(prompt: string, answer: string): Omit<SynonymCustomGroup, 'id' | 'createdAt' | 'updatedAt'> {
  return {
    prompt,
    answer,
    distractors: [`${answer}-distractor-1`, `${answer}-distractor-2`, `${answer}-distractor-3`],
    meaningZh: `${prompt} 的释义`,
    sentence: `This is a ___ example for ${prompt}.`,
  }
}

beforeAll(() => ensurePack())

beforeEach(async () => {
  await database.synonymCustomGroups.clear()
})

afterEach(async () => {
  await database.synonymCustomGroups.clear()
})

describe('addCustom', () => {
  it('从 cus-0001 递增，命中词条时写入 entryId，并记录 createdAt/updatedAt', async () => {
    const entry = (await ensurePack()).entries[0]!
    const now = 1_700_000_000_000
    const row = await synonymService.addCustom(input(entry.lemma, 'matched-answer'), now)
    expect(row.id).toBe('cus-0001')
    expect(row.entryId).toBe(entry.id)
    expect(row.createdAt).toBe(now)
    expect(row.updatedAt).toBe(now)
    expect(await database.synonymCustomGroups.count()).toBe(1)
  })
})

describe('updateCustom', () => {
  it('保留 id/createdAt，刷新 updatedAt 并重新关联 entryId', async () => {
    const pack = await ensurePack()
    const first = pack.entries[0]!
    const second = pack.entries[1]!
    const created = await synonymService.addCustom(input(first.lemma, 'first-answer'), 1_700_000_000_000)
    const updated = await synonymService.updateCustom(
      created.id,
      input(second.lemma, 'second-answer'),
      1_700_000_100_000,
    )
    expect(updated.id).toBe(created.id)
    expect(updated.createdAt).toBe(created.createdAt)
    expect(updated.updatedAt).toBe(1_700_000_100_000)
    expect(updated.prompt).toBe(second.lemma)
    expect(updated.entryId).toBe(second.id)
  })

  it('编辑不存在的组直接报错，不静默新增', async () => {
    await expect(
      synonymService.updateCustom('cus-9999', input('missing', 'answer'), 1_700_000_000_000),
    ).rejects.toThrow('不存在')
  })
})

describe('logSubmission', () => {
  it('写入题面/答案快照，删除自制组后历史仍可读', async () => {
    const group = {
      id: 'cus-0001',
      prompt: 'important',
      answer: 'crucial',
      meaningZh: '重要的',
    }
    await synonymService.logSubmission(group, 'CRUCIAL', true, 1_700_000_000_000)
    const [log] = await synonymService.listRecent(1)
    expect(log?.prompt).toBe('important')
    expect(log?.answer).toBe('crucial')
    expect(log?.meaningZh).toBe('重要的')
    expect(log?.chosen).toBe('CRUCIAL')
    expect(log?.correct).toBe(true)
  })
})

describe('addCustomBatch', () => {
  it('在一个批次内跳过已有、批内重复与静态组重复，只批量写入新增行', async () => {
    await synonymService.addCustom(input('existing', 'old'), 1_700_000_000_000)
    const staticGroup: SynonymGroup = {
      id: 'syn-9999',
      prompt: 'static',
      answer: 'fixed',
      distractors: ['a', 'b', 'c'],
      meaningZh: '静态',
      sentence: 'A ___ example.',
    }

    const result = await synonymService.addCustomBatch(
      [
        input('existing', 'old'),
        input(' Existing ', 'new'),
        input('static', 'different'),
        input('fresh', 'novel'),
        input('fresh', 'novel'),
      ],
      1_700_000_001_000,
      [staticGroup],
    )

    expect(result.added).toHaveLength(1)
    expect(result.added[0]?.id).toBe('cus-0002')
    expect(result.added[0]?.prompt).toBe('fresh')
    expect(result.duplicateCount).toBe(4)
    expect(await database.synonymCustomGroups.count()).toBe(2)
  })

  it('keepDuplicates=true 时保留同一目标的变体，不把批内重复当错误', async () => {
    const result = await synonymService.addCustomBatch(
      [input('vary', 'first'), input('vary', 'second')],
      1_700_000_000_000,
      [],
      true,
    )
    expect(result.duplicateCount).toBe(0)
    expect(result.added).toHaveLength(2)
  })

  it('空输入不开启事务也不写库', async () => {
    const result = await synonymService.addCustomBatch([], 1_700_000_000_000)
    expect(result).toEqual({ added: [], duplicateCount: 0 })
    expect(await database.synonymCustomGroups.count()).toBe(0)
  })
})
