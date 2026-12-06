// 词包搜索纯函数测试：查询归一化、字段匹配、相关度排序、同分稳定性与高亮切片。
import { describe, expect, it } from 'vitest'
import type { Entry } from '@/models/word-pack'
import {
  highlightSegments,
  normalizeQuery,
  searchEntries,
  type SearchableEntry,
} from '@/core/wordSearch'

function makeEntry(overrides: Partial<Entry> & Pick<Entry, 'id' | 'lemma'>): Entry {
  return {
    packId: 'environment-60',
    variants: [],
    pos: 'n.',
    meaningZh: '',
    groupId: 'g01',
    source: 'ai',
    qualityStatus: 'unreviewed',
    ...overrides,
  }
}

function makeItem(entry: Entry, groupTitle = '气候与天气'): SearchableEntry {
  return { entry, groupTitle }
}

describe('normalizeQuery', () => {
  it('去首尾空白并转小写', () => {
    expect(normalizeQuery('  Drought ')).toBe('drought')
  })

  it('纯空白视为未搜索', () => {
    expect(normalizeQuery('   ')).toBe('')
    expect(normalizeQuery('')).toBe('')
  })

  it('中文原样保留', () => {
    expect(normalizeQuery(' 干旱 ')).toBe('干旱')
  })
})

describe('searchEntries', () => {
  const drought = makeEntry({ id: 'ie-0001', lemma: 'drought', meaningZh: '干旱；旱灾' })
  const dry = makeEntry({ id: 'ie-0002', lemma: 'dry', meaningZh: '干燥的' })
  const dryness = makeEntry({ id: 'ie-0005', lemma: 'dryness', meaningZh: '干燥' })
  const arid = makeEntry({ id: 'ie-0003', lemma: 'arid', meaningZh: '干旱的；贫瘠的' })
  const mitigate = makeEntry({
    id: 'ie-0004',
    lemma: 'mitigate',
    variants: ['mitigation'],
    meaningZh: '缓解；减轻',
    groupId: 'g06',
  })
  const items: SearchableEntry[] = [
    makeItem(drought),
    makeItem(dry),
    makeItem(dryness),
    makeItem(arid),
    makeItem(mitigate, '政策与行动'),
  ]

  it('空查询不返回结果（由页面回落到分组浏览）', () => {
    expect(searchEntries(items, '')).toEqual([])
    expect(searchEntries(items, '   ')).toEqual([])
  })

  it('单词匹配大小写不敏感', () => {
    const hits = searchEntries(items, 'DROUGHT')
    expect(hits.map((hit) => hit.entry.id)).toEqual(['ie-0001'])
    expect(hits[0]!.matchField).toBe('lemma')
  })

  it('精确匹配优先于前缀，前缀优先于包含', () => {
    const hits = searchEntries(items, 'dry')
    expect(hits.map((hit) => hit.entry.id)).toEqual(['ie-0002', 'ie-0005'])
  })

  it('单词命中优先于释义命中', () => {
    const hits = searchEntries(items, '干旱')
    // drought / arid 的释义都含「干旱」，此时按原顺序稳定输出
    expect(hits.map((hit) => hit.entry.id)).toEqual(['ie-0001', 'ie-0003'])
    expect(hits.every((hit) => hit.matchField === 'meaningZh')).toBe(true)

    const mixed = searchEntries(items, 'mitig')
    expect(mixed[0]!.matchField).toBe('lemma')
    expect(mixed[0]!.entry.id).toBe('ie-0004')
  })

  it('拼写变体可命中', () => {
    const hits = searchEntries(items, 'mitigation')
    expect(hits.map((hit) => hit.entry.id)).toEqual(['ie-0004'])
    expect(hits[0]!.matchField).toBe('variants')
  })

  it('词群标题可命中该组词条', () => {
    const hits = searchEntries(items, '政策')
    expect(hits.map((hit) => hit.entry.id)).toEqual(['ie-0004'])
    expect(hits[0]!.matchField).toBe('group')
    expect(hits[0]!.groupTitle).toBe('政策与行动')
  })

  it('同分时保持词包原顺序', () => {
    const hits = searchEntries(items, '气候')
    expect(hits.map((hit) => hit.entry.id)).toEqual(['ie-0001', 'ie-0002', 'ie-0005', 'ie-0003'])
    expect(hits.every((hit) => hit.matchField === 'group')).toBe(true)
  })

  it('没有命中时返回空数组', () => {
    expect(searchEntries(items, 'zzzz')).toEqual([])
  })
})

describe('highlightSegments', () => {
  it('切出前后未命中的片段', () => {
    expect(highlightSegments('drought', 'ou')).toEqual([
      { text: 'dr', hit: false },
      { text: 'ou', hit: true },
      { text: 'ght', hit: false },
    ])
  })

  it('命中全部出现位置', () => {
    expect(highlightSegments('banana', 'an')).toEqual([
      { text: 'b', hit: false },
      { text: 'an', hit: true },
      { text: 'an', hit: true },
      { text: 'a', hit: false },
    ])
  })

  it('大小写不敏感但保留原文大小写', () => {
    expect(highlightSegments('Drought', 'drou')).toEqual([
      { text: 'Drou', hit: true },
      { text: 'ght', hit: false },
    ])
  })

  it('查询为空或未命中时返回整段原文', () => {
    expect(highlightSegments('drought', '')).toEqual([{ text: 'drought', hit: false }])
    expect(highlightSegments('drought', 'zzz')).toEqual([{ text: 'drought', hit: false }])
  })

  it('空文本返回单个空片段', () => {
    expect(highlightSegments('', 'a')).toEqual([{ text: '', hit: false }])
  })

  it('查询长于文本时不切分', () => {
    expect(highlightSegments('dry', 'drought')).toEqual([{ text: 'dry', hit: false }])
  })
})
