// 生词高亮单测：精确匹配口径（复数去尾 s 一次）、不命中不标记、上限控制、空词集。
import { describe, expect, it } from 'vitest'
import { collectNotebookWords, HIGHLIGHT_LIMIT, splitWithHighlights } from '../highlight'

describe('splitWithHighlights', () => {
  it('命中的词单独成片段且 hit=true，其余保持原文', () => {
    const segments = splitWithHighlights('The economist gave a brief analysis.', collectNotebookWords(['analysis']))
    expect(segments).toEqual([
      { text: 'The economist gave a brief ', hit: false },
      { text: 'analysis', hit: true },
      { text: '.', hit: false },
    ])
  })

  it('复数去尾 s 一次命中：briefs 命中 brief；-is→-es 变形不匹配（保守口径）', () => {
    const segments = splitWithHighlights('Two briefs differ.', collectNotebookWords(['brief']))
    expect(segments.filter((segment) => segment.hit).map((segment) => segment.text)).toEqual(['briefs'])
    // analyses 是 analysis 的复数，但去尾 s 得 analyse ≠ analysis，按保守口径不命中
    const noMatch = splitWithHighlights('Two analyses differ.', collectNotebookWords(['analysis']))
    expect(noMatch.some((segment) => segment.hit)).toBe(false)
  })

  it('不做 ed/ing 词形还原：analyzed 不命中 analysis', () => {
    const segments = splitWithHighlights('He analyzed the data.', collectNotebookWords(['analysis']))
    expect(segments.some((segment) => segment.hit)).toBe(false)
  })

  it('空词集时整段不标记', () => {
    const segments = splitWithHighlights('Plain text.', new Set())
    expect(segments).toEqual([{ text: 'Plain text.', hit: false }])
  })

  it('命中超过上限时只标记前 200 处', () => {
    const words = collectNotebookWords(['word'])
    const text = Array.from({ length: HIGHLIGHT_LIMIT + 10 }, () => 'word').join(' ')
    const segments = splitWithHighlights(text, words)
    expect(segments.filter((segment) => segment.hit)).toHaveLength(HIGHLIGHT_LIMIT)
  })

  it('大小写不敏感：The 与 the 等价匹配', () => {
    const segments = splitWithHighlights('Analysis came first.', collectNotebookWords(['Analysis']))
    expect(segments.some((segment) => segment.hit && segment.text === 'Analysis')).toBe(true)
  })
})
