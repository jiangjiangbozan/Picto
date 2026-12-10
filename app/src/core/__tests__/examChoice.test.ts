// 选项前缀拆分的边界：既不能把 “A. Paragraph A” 的正文首字母吃掉，
// 也不能把纯文本单选误判成带前缀。
import { describe, expect, it } from 'vitest'
import { buildChoices } from '@/core/examChoice'

describe('buildChoices', () => {
  it('带句点的字母前缀只去掉前缀，正文首字母保留', () => {
    expect(buildChoices(['A. Paragraph A', 'B. Paragraph B'])).toEqual([
      { key: 'A', text: 'Paragraph A' },
      { key: 'B', text: 'Paragraph B' },
    ])
  })

  it('字母后直接跟空格的前缀也能拆', () => {
    expect(buildChoices(['A constant conflict', 'B additional evidence'])).toEqual([
      { key: 'A', text: 'constant conflict' },
      { key: 'B', text: 'additional evidence' },
    ])
  })

  it('右括号写法与罗马数字前缀都能识别', () => {
    expect(buildChoices(['A) First point', 'B) Second point'])[0]).toEqual({ key: 'A', text: 'First point' })
    expect(buildChoices(['i Alpha', 'ii Beta'])).toEqual([
      { key: 'i', text: 'Alpha' },
      { key: 'ii', text: 'Beta' },
    ])
  })

  it('纯文本选项按顺序编号，不改写正文', () => {
    expect(buildChoices(['It may provide a solution.', 'It changes nothing.'])).toEqual([
      { key: 'A', text: 'It may provide a solution.' },
      { key: 'B', text: 'It changes nothing.' },
    ])
  })

  it('只有部分选项带前缀时整体回退成顺序编号，避免键错位', () => {
    const items = buildChoices(['A. Labelled', 'plain text'])
    expect(items[0]).toEqual({ key: 'A', text: 'A. Labelled' })
    expect(items[1]).toEqual({ key: 'B', text: 'plain text' })
  })

  it('空数组返回空数组', () => {
    expect(buildChoices([])).toEqual([])
  })
})
