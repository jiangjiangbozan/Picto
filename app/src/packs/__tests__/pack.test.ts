// 词包完整性测试：校验基础词群（g01–g06 各 10 词）、扩展词群（g07+ 各 100 词）、
// 引用与字段完整性。断言的是“管道通不通”与数据关系，不断言逐字段快照（general-agents 11.2）。
import { describe, expect, it } from 'vitest'
import {
  getEntriesByGroup,
  getExperimentEntryIds,
  getExperimentGroup,
  getPack,
} from '@/packs/environment-60'

const BASE_GROUP_IDS = ['g01', 'g02', 'g03', 'g04', 'g05', 'g06']

describe('词包数据完整性', () => {
  const pack = getPack()
  const baseGroups = pack.groups.filter((group) => BASE_GROUP_IDS.includes(group.id))
  const extensionGroups = pack.groups.filter((group) => !BASE_GROUP_IDS.includes(group.id))

  it('基础词群 6 个，扩展词群按 100 词一批追加，词条总数随批次增长', () => {
    expect(baseGroups).toHaveLength(6)
    expect(pack.entries.length).toBeGreaterThanOrEqual(60)
    expect(extensionGroups.length).toBeGreaterThanOrEqual(1)
  })

  it('词条 id 唯一，lemma 全词包唯一（听写按 lemma 匹配），且不使用 lemma 作为主键', () => {
    const ids = pack.entries.map((entry) => entry.id)
    const lemmas = pack.entries.map((entry) => entry.lemma)
    expect(new Set(ids).size).toBe(ids.length)
    expect(new Set(lemmas).size).toBe(lemmas.length)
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

  it('基础词群各 10 词，扩展词群各 100 词（分批生成的口径）', () => {
    for (const group of baseGroups) {
      expect(getEntriesByGroup(group.id).length).toBe(10)
    }
    for (const group of extensionGroups) {
      expect(getEntriesByGroup(group.id).length).toBe(100)
    }
  })

  it('例句与译文成对出现', () => {
    for (const entry of pack.entries) {
      expect(Boolean(entry.example)).toBe(Boolean(entry.exampleZh))
    }
  })

  it('全部词条均为 AI 草稿待人工审核（unreviewed），不伪装成已审核', () => {
    for (const entry of pack.entries) {
      expect(entry.qualityStatus).toBe('unreviewed')
    }
  })

  it('实验范围仅首批 60 词：A/B 各 30，A 组有图、B 组无图，首批词均有助记', () => {
    const { groupA, groupB } = getExperimentEntryIds()
    expect(groupA).toHaveLength(30)
    expect(groupB).toHaveLength(30)
    const entriesA = pack.entries.filter((entry) => groupA.includes(entry.id))
    const entriesB = pack.entries.filter((entry) => groupB.includes(entry.id))
    for (const entry of entriesA) expect(entry.imageFile).toBeTruthy()
    for (const entry of entriesB) expect(entry.imageFile).toBeUndefined()
    for (const entry of [...entriesA, ...entriesB]) {
      expect(entry.mnemonic?.trim().length).toBeGreaterThan(0)
    }
    for (const entry of entriesA) expect(getExperimentGroup(entry.id)).toBe('A')
    for (const entry of entriesB) expect(getExperimentGroup(entry.id)).toBe('B')
  })
})
