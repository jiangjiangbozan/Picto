// 生词本原词形匹配测试（PRD 8.4）：
// 精确匹配 lemma+variants，大小写与空白不敏感；不做词形还原；短语保留原文、不匹配。
import { describe, expect, it } from 'vitest'
import { matchEntryByLemma, normalizeLemmaText } from '@/core/notebook'
import type { Entry } from '@/models/word-pack'

function makeEntries(): Entry[] {
  return [
    {
      id: 'es-001',
      packId: 'environment-60',
      lemma: 'ecosystem',
      variants: [],
      pos: 'n.',
      meaningZh: '生态系统',
      groupId: 'g01',
      source: 'ai',
      qualityStatus: 'unreviewed',
    },
    {
      id: 'es-002',
      packId: 'environment-60',
      lemma: 'color',
      variants: ['colour'],
      pos: 'n.',
      meaningZh: '颜色',
      groupId: 'g01',
      source: 'ai',
      qualityStatus: 'unreviewed',
    },
  ]
}

describe('文本标准化 normalizeLemmaText', () => {
  it('去首尾空格、折叠内部空格、统一小写', () => {
    expect(normalizeLemmaText('  Eco   System ')).toBe('eco system')
  })
})

describe('原词形精确匹配 matchEntryByLemma', () => {
  it('lemma 精确命中（大小写与空格不敏感）', () => {
    expect(matchEntryByLemma(makeEntries(), ' Ecosystem ')?.id).toBe('es-001')
  })

  it('词条明确列出的变体可命中', () => {
    expect(matchEntryByLemma(makeEntries(), 'colour')?.id).toBe('es-002')
  })

  it('复数形式不做词形还原，不匹配', () => {
    expect(matchEntryByLemma(makeEntries(), 'ecosystems')).toBeUndefined()
  })

  it('时态变化不做词形还原，不匹配', () => {
    expect(matchEntryByLemma(makeEntries(), 'colored')).toBeUndefined()
  })

  it('短语保留原文，整体匹配失败', () => {
    expect(matchEntryByLemma(makeEntries(), 'coral reef ecosystem')).toBeUndefined()
  })

  it('空文本不匹配', () => {
    expect(matchEntryByLemma(makeEntries(), '   ')).toBeUndefined()
  })
})
