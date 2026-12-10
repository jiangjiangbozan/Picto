// 内置机考示例套题测试：结构通过边界校验、题号连续、题量符合雅思题型、均为原创示例声明。
import { describe, expect, it } from 'vitest'
import { EXAM_PACKS, listExamPacks, loadExamPack } from '@/packs/exam'
import { flattenSection, objectiveTotal } from '@/core/exam'

describe('exam pack manifest', () => {
  it('清单登记了内置示例套题且题量为 40/40', () => {
    const packs = listExamPacks()
    expect(packs).toHaveLength(EXAM_PACKS.length)
    const sample = packs.find((item) => item.paperId === 'academic-sample-01')
    expect(sample?.listeningQuestions).toBe(40)
    expect(sample?.readingQuestions).toBe(40)
    expect(sample?.writingTasks).toBe(2)
  })

  it('清单声明版权来源，避免被误认为真题', () => {
    for (const pack of listExamPacks()) {
      expect(pack.copyright.length).toBeGreaterThan(0)
    }
  })
})

describe('loadExamPack', () => {
  it('按需加载示例套题并通过结构校验', async () => {
    const paper = await loadExamPack('academic-sample-01')
    expect(paper.paperId).toBe('academic-sample-01')
    expect(paper.sections.map((section) => section.module)).toEqual([
      'listening',
      'reading',
      'writing',
      'speaking',
    ])
  })

  it('听力与阅读各 40 题，题号连续；客观题都有标准答案', async () => {
    const paper = await loadExamPack('academic-sample-01')
    for (const section of paper.sections.filter((item) => item.module === 'listening' || item.module === 'reading')) {
      const flat = flattenSection(section)
      expect(flat).toHaveLength(40)
      expect(objectiveTotal(section)).toBe(40)
      expect(flat.map((item) => item.question.number)).toEqual(
        Array.from({ length: 40 }, (_, index) => index + 1),
      )
      expect(flat.every((item) => (item.question.answer?.length ?? 0) > 0)).toBe(true)
    }
  })

  it('写作与口语任务不设标准答案，仅记录作答', async () => {
    const paper = await loadExamPack('academic-sample-01')
    const pending = paper.sections.filter((item) => item.module === 'writing' || item.module === 'speaking')
    expect(pending.length).toBe(2)
    for (const section of pending) {
      expect(flattenSection(section).every((item) => item.question.answer === undefined)).toBe(true)
    }
  })

  it('未知套题抛错，不做静默兜底', async () => {
    await expect(loadExamPack('not-exist')).rejects.toThrow('未找到套题')
  })
})
