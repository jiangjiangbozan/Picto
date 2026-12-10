// 机考核心纯函数测试：答案归一化容错、判分、band 换算、成绩单汇总。
import { describe, expect, it } from 'vitest'
import type { ExamAttempt, ExamPaper, ExamQuestion } from '@/models/exam'
import {
  bandForModule,
  buildExamResult,
  countWords,
  formatDuration,
  formatSpentTime,
  isResponseCorrect,
  nextModule,
  normalizeExamAnswer,
} from '@/core/exam'

function fill(id: string, number: number, answer: string[]): ExamQuestion {
  return { id, number, kind: 'fill-blank', prompt: 'The pool opens at ______.', answer }
}

function paper(): ExamPaper {
  return {
    paperId: 'test-paper',
    version: 1,
    title: '测试套题',
    subtitle: '仅用于测试',
    copyright: '测试用例自编内容',
    sections: [
      {
        id: 'listening',
        module: 'listening',
        title: 'Listening',
        durationSeconds: 600,
        passages: [],
        parts: [
          {
            id: 'l-p1',
            title: 'Part 1',
            instruction: 'Questions 1–2',
            questions: [
              fill('l1', 1, ['Monday', 'Mondays']),
              { id: 'l2', number: 2, kind: 'single-choice', prompt: 'Where?', options: ['Pool', 'Gym'], answer: ['A'] },
            ],
          },
        ],
      },
      {
        id: 'reading',
        module: 'reading',
        title: 'Reading',
        durationSeconds: 1200,
        passages: [{ id: 'p1', title: 'Passage 1', paragraphs: ['第一段'] }],
        parts: [
          {
            id: 'r-p1',
            title: 'Passage 1',
            instruction: 'Questions 1–2',
            passageId: 'p1',
            questions: [
              { id: 'r1', number: 1, kind: 'true-false-not-given', prompt: 'Statement A', answer: ['TRUE'] },
              fill('r2', 2, ['beehive']),
            ],
          },
        ],
      },
      {
        id: 'writing',
        module: 'writing',
        title: 'Writing',
        durationSeconds: 1200,
        passages: [],
        parts: [
          {
            id: 'w-p1',
            title: 'Writing Task 1',
            instruction: 'Write at least 150 words.',
            questions: [
              {
                id: 'w1',
                number: 1,
                kind: 'essay',
                prompt: 'Describe the chart.',
                minWords: 150,
              },
            ],
          },
        ],
      },
      {
        id: 'speaking',
        module: 'speaking',
        title: 'Speaking',
        durationSeconds: 300,
        passages: [],
        parts: [
          {
            id: 's-p1',
            title: 'Speaking Part 1',
            instruction: 'Answer the questions.',
            questions: [{ id: 's1', number: 1, kind: 'speaking', prompt: 'Where do you live?' }],
          },
        ],
      },
    ],
  }
}

function attemptOf(answers: Record<string, string>): ExamAttempt {
  return {
    id: 'attempt-1',
    paperId: 'test-paper',
    paperTitle: '测试套题',
    status: 'in-progress',
    currentModule: 'listening',
    sections: {
      listening: { remainingMs: 300_000, finishedAt: 1_700_000_000_000, spentMs: 300_000 },
      reading: { remainingMs: 600_000 },
      writing: { remainingMs: 0 },
      speaking: { remainingMs: 0 },
    },
    answers,
    startedAt: 1_700_000_000_000,
    updatedAt: 1_700_000_000_000,
  }
}

describe('normalizeExamAnswer', () => {
  it('折叠空白、忽略大小写与首尾标点', () => {
    expect(normalizeExamAnswer('  Monday  ')).toBe('monday')
    expect(normalizeExamAnswer('the   city centre')).toBe('the city centre')
    expect(normalizeExamAnswer('NOT GIVEN,')).toBe('not given')
  })

  it('统一全角字符', () => {
    expect(normalizeExamAnswer('ＡＢＣ')).toBe('abc')
  })
})

describe('isResponseCorrect', () => {
  it('答案数组中任一项匹配即判对，并容忍大小写与空格', () => {
    const question = fill('q1', 1, ['Monday', 'Mondays'])
    expect(isResponseCorrect(question, '  monday ')).toBe(true)
    expect(isResponseCorrect(question, 'MONDAYS')).toBe(true)
    expect(isResponseCorrect(question, 'Tuesday')).toBe(false)
  })

  it('未作答一律判错', () => {
    expect(isResponseCorrect(fill('q2', 2, ['Monday']), '   ')).toBe(false)
  })
})

describe('计时与字数', () => {
  it('formatDuration 按 mm:ss / h:mm:ss 输出', () => {
    expect(formatDuration(65_000)).toBe('1:05')
    expect(formatDuration(3_725_000)).toBe('1:02:05')
  })

  it('formatSpentTime 输出中文用时', () => {
    expect(formatSpentTime(45_000)).toBe('45 秒')
    expect(formatSpentTime(125_000)).toBe('2 分 5 秒')
  })

  it('countWords 统计英文单词且不计标点', () => {
    expect(countWords("It's a well-known café, isn't it?")).toBe(6)
    expect(countWords('   ')).toBe(0)
  })
})

describe('bandForModule', () => {
  it('仅对听力与阅读换算 band', () => {
    expect(bandForModule('listening', 30, 40)).toBeGreaterThan(0)
    expect(bandForModule('listening', 0, 40)).toBe(1)
    expect(bandForModule('writing', 0, 2)).toBeNull()
    expect(bandForModule('speaking', 0, 3)).toBeNull()
  })

  it('非 40 题套题按比例折算后仍能给出 band', () => {
    expect(bandForModule('reading', 2, 2)).toBe(9)
  })
})

describe('buildExamResult', () => {
  it('统计客观题正确数、分项用时与逐题回顾', () => {
    const result = buildExamResult(paper(), attemptOf({ l1: 'mondays', l2: 'B', r1: 'TRUE', r2: 'Beehive' }), 1_700_000_100_000)
    expect(result.objectiveTotal).toBe(4)
    expect(result.objectiveCorrect).toBe(3)
    expect(result.review).toHaveLength(6)
    expect(result.review.find((item) => item.questionId === 'l2')?.correct).toBe(false)
    expect(result.sections.find((item) => item.module === 'listening')?.spentMs).toBe(300_000)
    expect(result.pendingModules).toEqual(['writing', 'speaking'])
    // 参考总分只取已评分分项，写作口语未评分不影响听力/阅读 band
    expect(result.estimatedOverallBand).toBeGreaterThan(0)
  })

  it('写作与口语为仅记录状态，不计入客观题总数', () => {
    const result = buildExamResult(paper(), attemptOf({}), 1_700_000_100_000)
    const recorded = result.sections.filter((item) => item.status === 'recorded')
    expect(recorded).toHaveLength(2)
    expect(recorded.every((item) => item.correct === 0 && item.band === null)).toBe(true)
    expect(result.objectiveCorrect).toBe(0)
  })
})

describe('nextModule', () => {
  it('按套题分项顺序推进，最后返回 null', () => {
    expect(nextModule(paper(), 'listening')).toBe('reading')
    expect(nextModule(paper(), 'reading')).toBe('writing')
    expect(nextModule(paper(), 'speaking')).toBeNull()
  })
})
