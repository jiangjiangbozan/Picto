// 词书词条解析纯函数测试（fixture 均为自造数据，不含任何真实词书内容）。
import { describe, expect, it } from 'vitest'
import {
  looksLikeLemma,
  parseExcelRows,
  parsePdfText,
  parsePosMeaning,
  validateParseResult,
} from '../vocabParse'

describe('parsePosMeaning', () => {
  it('提取常见词性前缀', () => {
    expect(parsePosMeaning('vt. 抛弃;放弃')).toEqual({ pos: 'vt.', meaningZh: '抛弃;放弃' })
    expect(parsePosMeaning('n. 动物学')).toEqual({ pos: 'n.', meaningZh: '动物学' })
    expect(parsePosMeaning('adj. 可爱的')).toEqual({ pos: 'adj.', meaningZh: '可爱的' })
  })

  it('无词性标记时整体作为释义', () => {
    expect(parsePosMeaning('(缩)公元前')).toEqual({ pos: '', meaningZh: '(缩)公元前' })
    expect(parsePosMeaning('')).toEqual({ pos: '', meaningZh: '' })
  })

  it('只有词性没有释义时回退为原文', () => {
    expect(parsePosMeaning('n.')).toEqual({ pos: 'n.', meaningZh: 'n.' })
  })
})

describe('looksLikeLemma', () => {
  it('合法词形', () => {
    expect(looksLikeLemma('abandon')).toBe(true)
    expect(looksLikeLemma('A.D.')).toBe(true)
    expect(looksLikeLemma('ice-cream')).toBe(true)
    expect(looksLikeLemma("let's")).toBe(true)
    expect(looksLikeLemma('give up')).toBe(true)
  })

  it('非法词形', () => {
    expect(looksLikeLemma('')).toBe(false)
    expect(looksLikeLemma('抛弃')).toBe(false)
    expect(looksLikeLemma('n. 动物学')).toBe(false)
    expect(looksLikeLemma('12345')).toBe(false)
  })
})

describe('parseExcelRows', () => {
  it('三列布局（序号|词条|释义）', () => {
    const rows = [
      ['序号', '单词', '释义'],
      [1, 'abandon', 'vt. 抛弃;放弃'],
      ['2.0', 'zoom', 'v. 嗡嗡叫'],
    ]
    const result = parseExcelRows(rows)
    expect(result.entries).toHaveLength(2)
    expect(result.entries[0]!).toMatchObject({ lemma: 'abandon', pos: 'vt.', meaningZh: '抛弃;放弃' })
    expect(result.entries[1]!).toMatchObject({ lemma: 'zoom', pos: 'v.', meaningZh: '嗡嗡叫' })
    // 表头行不是有效词条，进 skipped 提示（预览确认时可见）。
    expect(result.skipped).toHaveLength(1)
    expect(result.skipped[0]!.line).toBe(2)
  })

  it('两列布局（词条|释义）', () => {
    const result = parseExcelRows([['apple', 'n. 苹果'], ['orange', 'n. 橙子']])
    expect(result.entries).toHaveLength(2)
    expect(result.entries[0]!).toMatchObject({ lemma: 'apple' })
  })

  it('重复词条进 skipped 且保留首次', () => {
    const result = parseExcelRows([
      [1, 'apple', 'n. 苹果'],
      [2, 'Apple', 'n. 苹果公司'],
    ])
    expect(result.entries).toHaveLength(1)
    expect(result.entries[0]!).toMatchObject({ lemma: 'apple', pos: 'n.', meaningZh: '苹果' })
    expect(result.skipped).toHaveLength(1)
    expect(result.skipped[0]!.reason).toContain('重复')
  })

  it('非法行与缺释义行进 skipped（含表头行）', () => {
    const result = parseExcelRows([['序号', '单词', '释义'], ['x', '', ''], [3, 'empty', '']])
    expect(result.entries).toHaveLength(0)
    expect(result.skipped.length).toBeGreaterThanOrEqual(2)
    expect(result.skipped.some((item) => item.reason === '该行缺少释义')).toBe(true)
  })

  it('空行被忽略不进 skipped', () => {
    const result = parseExcelRows([['', '', ''], ['   ', null, '']])
    expect(result.entries).toHaveLength(0)
    expect(result.skipped).toHaveLength(0)
  })
})

describe('parsePdfText', () => {
  it('序号+词条+词性+释义同行', () => {
    const text = '1 abandon vt. 抛弃;放弃\n2 zoo n. 动物园'
    const result = parsePdfText(text)
    expect(result.entries).toHaveLength(2)
    expect(result.entries[0]!).toMatchObject({ lemma: 'abandon', pos: 'vt.', meaningZh: '抛弃;放弃', line: 1 })
    expect(result.entries[1]!).toMatchObject({ lemma: 'zoo' })
  })

  it('缩写词形（含点）与无序号行', () => {
    const result = parsePdfText('A.D. 公元')
    expect(result.entries).toHaveLength(1)
    expect(result.entries[0]!).toMatchObject({ lemma: 'A.D.', pos: '', meaningZh: '公元' })
  })

  it('无释义孤行进 skipped', () => {
    const result = parsePdfText('1 abandon\n2 zoom n. 动力')
    expect(result.entries).toHaveLength(1)
    expect(result.skipped).toHaveLength(1)
    expect(result.skipped[0]!.reason).toContain('缺少释义')
  })

  it('中文行与乱行进 skipped', () => {
    const result = parsePdfText('第一章 基础词汇\n目录')
    expect(result.entries).toHaveLength(0)
    expect(result.skipped.length).toBe(2)
  })
})

describe('validateParseResult', () => {
  it('空结果不通过并给出提示', () => {
    const check = validateParseResult({ entries: [], skipped: [] })
    expect(check.ok).toBe(false)
    expect(check.message).toContain('没有解析出任何词条')
  })

  it('正常结果通过', () => {
    const check = validateParseResult({ entries: [{ lemma: 'a', pos: '', meaningZh: 'b' }], skipped: [] })
    expect(check.ok).toBe(true)
  })
})
