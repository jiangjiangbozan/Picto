// 自制替换组表格解析单测：表头别名、行级校验、空行跳过、缺列拒绝、模板可回读。
import { describe, expect, it } from 'vitest'
import {
  parseSynonymSheet,
  SYNONYM_SHEET_HEADERS,
  SYNONYM_SHEET_SAMPLE,
  toCustomInputs,
} from '../synonymSheet'

const GOOD_HEADERS = ['目标表达', '正确替换', '干扰项1', '干扰项2', '干扰项3', '中文释义', '例句']

function row(values: (string | undefined)[]): Record<string, unknown> {
  const record: Record<string, unknown> = {}
  GOOD_HEADERS.forEach((header, index) => {
    record[header] = values[index]
  })
  return record
}

const GOOD = ['significant', 'considerable', 'minor', 'slight', 'trivial', '重要的', 'a ___ improvement in air quality.']

describe('parseSynonymSheet', () => {
  it('下载模板的表头与示例行可直接回读', () => {
    const record = Object.fromEntries(SYNONYM_SHEET_HEADERS.map((header, index) => [header, SYNONYM_SHEET_SAMPLE[index]]))
    const outcome = parseSynonymSheet([record])
    expect(outcome.skipped).toHaveLength(0)
    expect(outcome.parsed).toHaveLength(1)
    expect(outcome.parsed[0]?.prompt).toBe('significant')
    expect(outcome.parsed[0]?.sentence).toContain('___')
  })

  it('标准七列解析成功', () => {
    const outcome = parseSynonymSheet([row(GOOD), row(GOOD.map((v, i) => (i === 0 ? 'crucial' : v)))])
    expect(outcome.parsed).toHaveLength(2)
    expect(outcome.parsed[0]?.prompt).toBe('significant')
    expect(outcome.parsed[0]?.distractors).toEqual(['minor', 'slight', 'trivial'])
    expect(outcome.skipped).toHaveLength(0)
  })

  it('英文表头别名可识别（大小写不敏感）', () => {
    const outcome = parseSynonymSheet([
      {
        target: 'important',
        answer: 'crucial',
        Distractor1: 'a',
        distractor2: 'b',
        DISTRACTOR3: 'c',
        Meaning: '重要的',
        Sentence: 'an ___ step.',
      },
    ])
    expect(outcome.parsed).toHaveLength(1)
    expect(outcome.parsed[0]?.sentence).toBe('an ___ step.')
  })

  it('空行静默跳过，非法行带行号与原因', () => {
    const outcome = parseSynonymSheet([row(GOOD), row(GOOD.map(() => '')), row(['dup', 'same', 'same', 'b', 'c', 'x', 'has ___'])])
    expect(outcome.parsed).toHaveLength(1)
    expect(outcome.skipped).toHaveLength(1)
    expect(outcome.skipped[0]?.row).toBe(4)
    expect(outcome.skipped[0]?.reason).toContain('重复')
  })

  it('缺少必填列时整批拒绝并指明缺哪些列', () => {
    const outcome = parseSynonymSheet([{ 目标表达: 'x', answer: 'y' }])
    expect(outcome.parsed).toHaveLength(0)
    expect(outcome.skipped[0]?.reason).toContain('缺少必填列')
    expect(outcome.skipped[0]?.reason).toContain('例句')
  })

  it('空表给出明确提示', () => {
    const outcome = parseSynonymSheet([])
    expect(outcome.skipped[0]?.reason).toContain('没有任何数据行')
  })

  it('toCustomInputs 输出可直接交给 addCustom（id/createdAt 由服务生成）', () => {
    const outcome = parseSynonymSheet([row(GOOD)])
    const inputs = toCustomInputs(outcome.parsed)
    expect(inputs[0]).toEqual({
      prompt: 'significant',
      answer: 'considerable',
      distractors: ['minor', 'slight', 'trivial'],
      meaningZh: '重要的',
      sentence: 'a ___ improvement in air quality.',
    })
  })
})
