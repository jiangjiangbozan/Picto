// 词包完整性测试：校验《雅思词汇真经》词库（22 个主题章节、3592 词）、引用与字段完整性。
// 断言的是“管道通不通”与数据关系，不断言逐字段快照（general-agents 11.2）。
import { beforeAll, describe, expect, it } from 'vitest'
import { readdirSync } from 'node:fs'
import type { WordPack } from '@/models/word-pack'
import { ensurePack, getEntriesByGroup, getExperimentEntryIds, getExperimentGroup, getPack } from '@/packs/environment-60'

const CHAPTER_IDS = Array.from({ length: 22 }, (_, index) => `g${String(index + 1).padStart(2, '0')}`)
const EXPECTED_ENTRY_COUNT = 3592

describe('词包数据完整性', () => {
  // 词包改为按需加载（D44）：测试里先显式加载，再走同步查询。
  // 全量并行跑单测时 3592 词的解析与校验可能超过默认 10 秒，这里放宽到 60 秒。
  let pack: WordPack
  beforeAll(async () => {
    pack = await ensurePack()
  }, 60_000)

  it('加载是幂等的：ensurePack 并发调用共享同一份词包实例，getPack 与之一致', async () => {
    const [first, second] = await Promise.all([ensurePack(), ensurePack()])
    expect(first).toBe(pack)
    expect(second).toBe(pack)
    expect(getPack()).toBe(pack)
  })

  it('词包元信息：packId 保持 environment-60，version 4，标题为《雅思词汇真经》', () => {
    expect(pack.packId).toBe('environment-60')
    expect(pack.version).toBe(4)
    expect(pack.title).toBe('雅思词汇真经')
  })

  it('分组 22 个，id 为 g01–g22 且无重复，与章节顺序一致', () => {
    const ids = pack.groups.map((group) => group.id)
    expect(ids).toEqual(CHAPTER_IDS)
    expect(new Set(ids).size).toBe(ids.length)
    for (const group of pack.groups) {
      expect(group.title.trim().length).toBeGreaterThan(0)
    }
  })

  it('词条总数 3592，id 唯一，lemma（小写）全词包唯一，且不使用 lemma 作为主键', () => {
    const ids = pack.entries.map((entry) => entry.id)
    const lemmas = pack.entries.map((entry) => entry.lemma.toLowerCase())
    expect(pack.entries).toHaveLength(EXPECTED_ENTRY_COUNT)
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
      expect(Array.isArray(entry.variants)).toBe(true)
    }
  })

  it('各章词数之和等于词条总数，每章非空', () => {
    let total = 0
    for (const group of pack.groups) {
      const count = getEntriesByGroup(group.id).length
      expect(count).toBeGreaterThan(0)
      total += count
    }
    expect(total).toBe(pack.entries.length)
    expect(total).toBe(EXPECTED_ENTRY_COUNT)
  })

  it('词条 id 按 CSV 顺序以 zj- 4 位递增编号，首尾符合预期', () => {
    expect(pack.entries[0]?.id).toBe('zj-0001')
    expect(pack.entries[pack.entries.length - 1]?.id).toBe('zj-3592')
    const idPattern = /^zj-\d{4}$/
    for (const entry of pack.entries) expect(entry.id).toMatch(idPattern)
  })

  it('例句与译文成对出现且全部非空，英文以句末标点收尾', () => {
    for (const entry of pack.entries) {
      expect(Boolean(entry.example)).toBe(Boolean(entry.exampleZh))
      expect(entry.example?.trim().length ?? 0).toBeGreaterThan(0)
      expect(entry.exampleZh?.trim().length ?? 0).toBeGreaterThan(0)
      expect(entry.example).toMatch(/[.!?。！？"”)]$/)
    }
  })

  // 字段校验是纯内存循环，不摸磁盘；配图文件存在性单独成测（见下）。
  it('全部词条都有助记与配图字段，imageFile 为 zj-xxxx.webp 格式', () => {
    for (const entry of pack.entries) {
      expect(entry.mnemonic?.trim().length ?? 0).toBeGreaterThan(10)
      expect(entry.imageFile).toMatch(/^zj-\d{4}\.webp$/)
    }
  })

  it('助记内容完整有效：无截断、无重复、括号平衡且有句末标点', () => {
    const seen = new Map<string, string>()
    for (const entry of pack.entries) {
      const value = entry.mnemonic?.trim() ?? ''
      expect(value.length).toBeGreaterThanOrEqual(20)
      expect(value).not.toMatch(/[….]+\s*$/)
      expect(value).toMatch(/[。！？.!?]$/)
      expect((value.match(/（/g)?.length ?? 0)).toBe((value.match(/）/g)?.length ?? 0))
      expect((value.match(/\(/g)?.length ?? 0)).toBe((value.match(/\)/g)?.length ?? 0))
      expect(seen.has(value)).toBe(false)
      seen.set(value, entry.id)
    }
  })

  // 配图文件存在性：此前 3592 个词条逐个 existsSync（同步 stat），全量并行跑单测时
  // 磁盘竞争导致超时 flaky；改为 readdirSync 一次枚举目录后纯内存比对，只碰一次磁盘。
  it('全部词条的配图文件真实存在（目录集合比对）', () => {
    const imageDir = `${process.cwd()}/public/assets/images/`
    const present = new Set(readdirSync(imageDir))
    for (const entry of pack.entries) {
      expect(present.has(entry.imageFile ?? '')).toBe(true)
    }
  })

  it('全部词条为 curated 来源、unreviewed 待人工审核，不伪装成已审核', () => {
    for (const entry of pack.entries) {
      expect(entry.source).toBe('curated')
      expect(entry.qualityStatus).toBe('unreviewed')
    }
  })

  it('实验分组为空数组：原 60 词图像对照样本已随词库替换失效，任意词条归入 B 组', () => {
    const { groupA, groupB } = getExperimentEntryIds()
    expect(groupA).toEqual([])
    expect(groupB).toEqual([])
    for (const entry of pack.entries) {
      expect(getExperimentGroup(entry.id)).toBe('B')
    }
  })
})
