import { describe, expect, it } from 'vitest'
import type { Entry } from '@/models/word-pack'
import { buildChoiceQuestion, formSimilarity, meaningSimilarity } from '@/core/studyQuestions'

function entry(id: string, lemma: string, meaningZh: string, groupId = 'g1'): Entry {
  return {
    id,
    packId: 'test-book',
    lemma,
    variants: [],
    pos: 'n.',
    meaningZh,
    groupId,
    source: 'user',
    qualityStatus: 'accepted',
  }
}

const target = entry('e1', 'adapt', '适应；改编', 'g1')
const entries: Entry[] = [
  target,
  entry('e2', 'adopt', '采用；收养', 'g1'),
  entry('e3', 'adept', '熟练的；内行', 'g1'),
  entry('e4', 'adjust', '调整；适应', 'g1'),
  entry('e5', 'banana', '香蕉', 'g2'),
  entry('e6', 'crowd', '人群；拥挤', 'g2'),
]

describe('studyQuestions', () => {
  it('词形相似度更偏向拼写接近的词', () => {
    expect(formSimilarity('adapt', 'adopt')).toBeGreaterThan(formSimilarity('adapt', 'banana'))
    expect(formSimilarity('adapt', 'adapt')).toBe(1)
  })

  it('词义相似度能识别共享释义片段', () => {
    expect(meaningSimilarity('适应；改编', '调整；适应')).toBeGreaterThan(
      meaningSimilarity('适应；改编', '香蕉'),
    )
  })

  it('词形题包含四个不重复选项且答案下标指向目标词', () => {
    const question = buildChoiceQuestion('form', target, entries, 4, 7)
    expect(question).not.toBeNull()
    expect(question!.options).toHaveLength(4)
    expect(new Set(question!.options).size).toBe(4)
    expect(question!.options[question!.answerIndex]).toBe('adapt')
    expect(question!.prompt).toBe('适应；改编')
    // 形似词优先进入选项。
    expect(question!.options).toContain('adopt')
  })

  it('词义题包含四个不重复释义且答案指向目标释义', () => {
    const question = buildChoiceQuestion('meaning', target, entries, 4, 7)
    expect(question).not.toBeNull()
    expect(question!.options).toHaveLength(4)
    expect(new Set(question!.options).size).toBe(4)
    expect(question!.options[question!.answerIndex]).toBe('适应；改编')
    expect(question!.prompt).toBe('adapt')
  })

  it('本地词库不足四个唯一选项时返回 null，不拿重复项凑数', () => {
    const tiny = [target, entry('e2', 'adopt', '采用；收养')]
    expect(buildChoiceQuestion('form', target, tiny, 4)).toBeNull()
    expect(buildChoiceQuestion('meaning', target, tiny, 4)).toBeNull()
  })
})
