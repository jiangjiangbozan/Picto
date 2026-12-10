// 雅思话题映射单测：22 章全覆盖且不重叠、反向索引正确、词条级 topic 优先。
import { describe, expect, it } from 'vitest'
import { topicIdOfGroup, topicLabelOf, topicOfEntry, VOCAB_TOPICS } from '../topics'

describe('VOCAB_TOPICS', () => {
  it('22 个章节全部归类且互不重叠', () => {
    const all = VOCAB_TOPICS.flatMap((topic) => topic.groupIds)
    expect(all).toHaveLength(22)
    expect(new Set(all).size).toBe(22)
    for (let index = 1; index <= 22; index += 1) {
      const groupId = `g${String(index).padStart(2, '0')}`
      expect(all).toContain(groupId)
    }
  })

  it('每个话题有标签且至少归入一个章节', () => {
    for (const topic of VOCAB_TOPICS) {
      expect(topic.label.trim().length).toBeGreaterThan(0)
      expect(topic.groupIds.length).toBeGreaterThan(0)
    }
  })
})

describe('topicIdOfGroup / topicLabelOf', () => {
  it('正向与反向查询一致', () => {
    expect(topicIdOfGroup('g05')).toBe('education')
    expect(topicLabelOf('education')).toBe('教育与语言')
    expect(topicIdOfGroup('g99')).toBeUndefined()
    expect(topicLabelOf(undefined)).toBeUndefined()
  })
})

describe('topicOfEntry', () => {
  it('词条自带 topic 字段优先于章节归纳', () => {
    expect(topicOfEntry({ topic: 'technology', groupId: 'g01' })).toBe('technology')
    expect(topicOfEntry({ groupId: 'g01' })).toBe('nature')
  })
})
