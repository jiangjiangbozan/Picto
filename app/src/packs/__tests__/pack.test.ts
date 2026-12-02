// 词包完整性测试：校验 60 词、6 词群、引用与字段完整性。
// 断言的是“管道通不通”与数据关系，不断言逐字段快照（general-agents 11.2）。
import { describe, expect, it } from 'vitest'
import { getEntriesByGroup, getExperimentGroup, getPack } from '@/packs/environment-60'

describe('词包数据完整性', () => {
  const pack = getPack()

  it('首批 60 词，分 6 个词群', () => {
    expect(pack.entries.length).toBe(60)
    expect(pack.groups.length).toBe(6)
  })

  it('词条 id 唯一，且不使用 lemma 作为主键', () => {
    const ids = pack.entries.map((entry) => entry.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const entry of pack.entries) {
      expect(entry.id).not.toBe(entry.lemma)
    }
  })

  it('每个词条引用存在的词群，packId 与词包一致，必填字段非空', () => {
    const groupIds = new Set(pack.groups.map((group) => group.id))
    for (const entry of pack.entries) {
      expect(groupIds.has(entry.groupId)).toBe(true)
      expect(entry.packId).toBe(pack.packId)
      for (const field of [entry.lemma, entry.pos, entry.meaningZh]) {
        expect(field.trim().length).toBeGreaterThan(0)
      }
    }
  })

  it('每个词群恰好 10 个词（A/B 对照实验可按词群配对）', () => {
    for (const group of pack.groups) {
      expect(getEntriesByGroup(group.id).length).toBe(10)
    }
  })

  it('例句与译文成对出现', () => {
    for (const entry of pack.entries) {
      expect(Boolean(entry.example)).toBe(Boolean(entry.exampleZh))
    }
  })

  it('MVP 首轮内容全部标记待人工审核（unreviewed），不伪装成已审核', () => {
    for (const entry of pack.entries) {
      expect(entry.qualityStatus).toBe('unreviewed')
    }
  })

  it('60 词都有助记，A/B 分组各 30 词且与图片字段一致', () => {
    const groupA = pack.entries.filter((entry) => getExperimentGroup(entry.id) === 'A')
    const groupB = pack.entries.filter((entry) => getExperimentGroup(entry.id) === 'B')
    for (const entry of pack.entries) {
      expect(entry.mnemonic?.trim().length).toBeGreaterThan(0)
    }
    expect(groupA).toHaveLength(30)
    expect(groupB).toHaveLength(30)
    expect(groupA.every((entry) => entry.imageFile)).toBe(true)
    expect(groupB.every((entry) => entry.imageFile === undefined)).toBe(true)
  })
})
