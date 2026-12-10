// 写作离线诊断测试：锁定切段、切句、连接词、重复词与 Task 1/2 结构检测的口径。
import { describe, expect, it } from 'vitest'
import { analyzeWriting, findRepeatedWords, splitParagraphs } from '@/core/writingCheck'

const TASK2_GOOD = [
  'I believe that public transport should be free for students. This essay argues that the benefits outweigh the costs.',
  'Firstly, free buses reduce the financial burden on families. For example, a student who travels twice a day would save a considerable amount every month. Moreover, cheaper travel encourages attendance.',
  'Secondly, such a policy cuts congestion around schools. However, the government must fund the subsidy from existing tax revenue, because fares currently cover only part of the cost.',
  'In conclusion, although the scheme is expensive, the educational and environmental gains are larger.',
].join('\n\n')

const TASK1_NO_OVERVIEW = [
  'The chart shows the number of visitors to three museums between 2000 and 2015.',
  'The British Museum had the highest figure throughout the period. It rose from 4 million to 6 million.',
  'The other two museums stayed below 3 million. Their numbers fluctuated slightly.',
].join('\n\n')

describe('splitParagraphs', () => {
  it('把连续空行折叠成段落分隔，并丢弃空白段', () => {
    expect(splitParagraphs('第一段\n\n\n第二段\n  \n第三段')).toEqual(['第一段', '第二段', '第三段'])
  })
})

describe('findRepeatedWords', () => {
  it('排除功能词，只保留出现 3 次以上的实词', () => {
    const text = 'Students need transport. Transport is cheap. The transport system works. Students agree.'
    const repeated = findRepeatedWords(text)
    expect(repeated.map((item) => item.word)).toContain('transport')
    expect(repeated.map((item) => item.word)).not.toContain('students')
  })
})

describe('analyzeWriting', () => {
  it('完整 Task 2 能通过字数、段落、立场与连接词检查', () => {
    const report = analyzeWriting(TASK2_GOOD, 2)
    expect(report.words).toBeGreaterThanOrEqual(80)
    expect(report.paragraphs).toBe(4)
    expect(report.hasPosition).toBe(true)
    expect(report.connectiveCount).toBeGreaterThanOrEqual(4)
    expect(report.items.find((item) => item.key === 'position')?.status).toBe('good')
  })

  it('Task 1 缺少 overview 时给出 warn，而不是假装通过', () => {
    const report = analyzeWriting(TASK1_NO_OVERVIEW, 1)
    expect(report.hasOverview).toBe(false)
    expect(report.items.find((item) => item.key === 'overview')?.status).toBe('warn')
  })

  it('词数低于最低要求时词项为 warn，且不产出分数', () => {
    const report = analyzeWriting('Too short.', 2)
    const words = report.items.find((item) => item.key === 'words')
    expect(words?.status).toBe('warn')
    expect(report.items.every((item) => !/band|分$/.test(item.label))).toBe(true)
  })

  it('按 40 词阈值统计超长句占比', () => {
    const long = `${'word '.repeat(45).trim()}. Short one.`
    const report = analyzeWriting(long, 2)
    expect(report.longSentenceRatio).toBe(50)
  })
})
