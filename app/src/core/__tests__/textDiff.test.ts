// 词级 diff 单测：同文、全异、部分修改、截断与空文本边界。
import { describe, expect, it } from 'vitest'
import { diffSentences, diffWords, DIFF_TOKEN_LIMIT } from '../textDiff'

describe('diffWords', () => {
  it('完全相同：全部 same，无 added/removed', () => {
    const segments = diffWords('the chart shows sales', 'the chart shows sales')
    expect(segments).toEqual([{ type: 'same', text: 'the chart shows sales' }])
  })

  it('完全不同：旧词整体 removed，新词整体 added', () => {
    const segments = diffWords('sales rose', 'costs fell')
    expect(segments).toEqual([
      { type: 'removed', text: 'sales rose' },
      { type: 'added', text: 'costs fell' },
    ])
  })

  it('部分修改：公共词保持 same，新增与删除分开标记', () => {
    const segments = diffWords('the chart shows a sharp rise', 'the graph shows a rapid rise')
    const removed = segments.filter((segment) => segment.type === 'removed').flatMap((segment) => segment.text.split(' '))
    const added = segments.filter((segment) => segment.type === 'added').flatMap((segment) => segment.text.split(' '))
    expect(removed).toEqual(['chart', 'sharp'])
    expect(added).toEqual(['graph', 'rapid'])
    expect(segments.filter((segment) => segment.type === 'same').length).toBeGreaterThan(0)
  })

  it('旧稿有而新稿没有：标记 removed', () => {
    const segments = diffWords('sales rose sharply in july', 'sales rose in july')
    expect(segments.filter((segment) => segment.type === 'removed').map((segment) => segment.text)).toEqual(['sharply'])
  })

  it('新稿插入新词：标记 added', () => {
    const segments = diffWords('sales rose in july', 'sales rose sharply in july')
    expect(segments.filter((segment) => segment.type === 'added').map((segment) => segment.text)).toEqual(['sharply'])
  })

  it('空文本边界：一方为空时另一方整体标记', () => {
    expect(diffWords('', 'new text only')).toEqual([{ type: 'added', text: 'new text only' }])
    expect(diffWords('old text only', '')).toEqual([{ type: 'removed', text: 'old text only' }])
    expect(diffWords('', '')).toEqual([])
  })

  it('超过 token 上限时截断：只比较前 500 词，尾部差异不参与', () => {
    const head = Array.from({ length: DIFF_TOKEN_LIMIT }, (_, index) => `w${index}`).join(' ')
    // 两边的尾部差异词都在第 501 位，截断后不参与比较，输出为纯 same
    const segments = diffWords(`${head} tail-a`, `${head} tail-b`)
    expect(segments).toEqual([{ type: 'same', text: head }])
  })
})

describe('diffSentences', () => {
  it('按句末标点切句：只改一句时其余句子保持 same', () => {
    const segments = diffSentences(
      'Sales rose in July. Costs fell sharply. Demand was stable.',
      'Sales rose in July. Costs dropped sharply. Demand was stable.',
    )
    const removed = segments.filter((segment) => segment.type === 'removed').map((segment) => segment.text)
    const added = segments.filter((segment) => segment.type === 'added').map((segment) => segment.text)
    expect(removed).toEqual(['Costs fell sharply.'])
    expect(added).toEqual(['Costs dropped sharply.'])
    expect(segments.filter((segment) => segment.type === 'same').length).toBeGreaterThan(0)
  })

  it('空文本与无句末标点边界不丢内容', () => {
    expect(diffSentences('', 'One sentence without period')).toEqual([
      { type: 'added', text: 'One sentence without period' },
    ])
    expect(diffSentences('Only one sentence', '')).toEqual([
      { type: 'removed', text: 'Only one sentence' },
    ])
    expect(diffSentences('', '')).toEqual([])
  })
})
