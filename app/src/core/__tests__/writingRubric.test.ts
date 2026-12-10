// 写作 rubric 自评单测：条目完整性、维度汇总与未知条目忽略口径。
import { describe, expect, it } from 'vitest'
import { summarizeRubric, WRITING_DIMENSION_LABELS, WRITING_RUBRICS, type WritingTaskKind } from '../writingRubric'

describe('WRITING_RUBRICS', () => {
  it('两套条目均覆盖四个维度且没有空维度', () => {
    const kinds: WritingTaskKind[] = ['task1', 'task2']
    for (const kind of kinds) {
      const items = WRITING_RUBRICS[kind]
      expect(items.length).toBeGreaterThanOrEqual(10)
      const dimensions = new Set(items.map((item) => item.dimension))
      for (const dimension of Object.keys(WRITING_DIMENSION_LABELS)) {
        expect(dimensions.has(dimension as never)).toBe(true)
      }
    }
  })

  it('条目 id 在两套清单内唯一且文本非空', () => {
    const all = [...WRITING_RUBRICS.task1, ...WRITING_RUBRICS.task2]
    expect(new Set(all.map((item) => item.id)).size).toBe(all.length)
    for (const item of all) expect(item.text.trim().length).toBeGreaterThan(5)
  })
})

describe('summarizeRubric', () => {
  it('全勾时各维度达成率 100%', () => {
    const checks: Record<string, boolean> = {}
    for (const item of WRITING_RUBRICS.task2) checks[item.id] = true
    const summary = summarizeRubric('task2', checks)
    expect(summary.overallRatio).toBe(100)
    for (const dimension of summary.byDimension) expect(dimension.ratio).toBe(100)
  })

  it('半勾时按比例汇总', () => {
    const items = WRITING_RUBRICS.task1
    const checks: Record<string, boolean> = {}
    for (let index = 0; index < Math.floor(items.length / 2); index += 1) {
      const item = items[index]
      if (item) checks[item.id] = true
    }
    const summary = summarizeRubric('task1', checks)
    expect(summary.overallRatio).toBe(Math.round((Math.floor(items.length / 2) / items.length) * 100))
    // 每个维度的 checked ≤ total
    for (const dimension of summary.byDimension) expect(dimension.checked).toBeLessThanOrEqual(dimension.total)
  })

  it('未知条目 ID 被忽略，不推高达成率', () => {
    const summary = summarizeRubric('task1', { nonexistent: true, another: true })
    expect(summary.overallRatio).toBe(0)
  })

  it('空勾选集 overallRatio 为 0 而非 null', () => {
    expect(summarizeRubric('task2', {}).overallRatio).toBe(0)
  })
})
