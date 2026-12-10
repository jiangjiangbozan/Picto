// 时间分配诊断单测：估算口径（相邻题号 + 时间递增）固化为用例。
import { describe, expect, it } from 'vitest'
import { buildExamTimingReport, OFFICIAL_PACE_SECONDS, slowQuestionIdsOf } from '../examTiming'
import type { ExamAttempt, ExamModule, ExamReviewItem } from '@/models/exam'

const T0 = 1_800_000_000_000

function reviewItem(number: number, module: ExamModule, response: string, _updatedAt: number): ExamReviewItem {
  return {
    questionId: `q${number}`,
    number,
    module,
    partTitle: `Part ${module}`,
    kind: 'single-choice',
    prompt: `题目 ${number}`,
    response,
    accepted: ['a'],
    correct: true,
  }
}

function attemptWith(review: ExamReviewItem[], answerMeta: Record<string, { answeredAt: number; updatedAt: number }>): ExamAttempt {
  return {
    id: 'a1',
    paperId: 'p1',
    paperTitle: '示例卷',
    status: 'submitted',
    currentModule: 'listening',
    sections: {
      listening: { remainingMs: 0, spentMs: 1_800_000, finishedAt: T0 + 1_800_000 },
      reading: { remainingMs: 0, spentMs: 0, finishedAt: T0 + 1_800_000 },
      writing: { remainingMs: 0, spentMs: 0, finishedAt: T0 + 1_800_000 },
      speaking: { remainingMs: 0, spentMs: 0, finishedAt: T0 + 1_800_000 },
    },
    answers: {},
    answerMeta,
    startedAt: T0,
    updatedAt: T0,
    result: { sections: [], objectiveCorrect: 0, objectiveTotal: 0, listeningBand: null, readingBand: null, estimatedOverallBand: null, pendingModules: [], submittedAt: T0, review },
  }
}

describe('buildExamTimingReport', () => {
  it('无 answerMeta 时 available=false，全部耗时为 null', () => {
    const item = reviewItem(1, 'listening', 'a', T0)
    const report = buildExamTimingReport(attemptWith([item], {}))
    expect(report.available).toBe(false)
    const listening = report.modules.find((module) => module.module === 'listening')
    expect(listening?.perQuestion.every((question) => question.seconds === null)).toBe(true)
  })

  it('相邻题号且时间递增：给出耗时差', () => {
    const meta = {
      q1: { answeredAt: T0, updatedAt: T0 + 60_000 },
      q2: { answeredAt: T0 + 60_000, updatedAt: T0 + 105_000 },
      q3: { answeredAt: T0 + 105_000, updatedAt: T0 + 165_000 },
    }
    const report = buildExamTimingReport(
      attemptWith([reviewItem(1, 'listening', 'a', T0), reviewItem(2, 'listening', 'b', T0 + 105_000), reviewItem(3, 'listening', 'c', T0 + 165_000)], meta),
    )
    const listening = report.modules.find((module) => module.module === 'listening')
    expect(listening?.perQuestion.map((question) => question.seconds)).toEqual([null, 45, 60])
    expect(listening?.estimated).toBe(2)
    expect(listening?.avgSeconds).toBeCloseTo(52.5)
  })

  it('跳题回头补答：按落笔顺序估算，间隔如实计入、不产生负值', () => {
    // 实际落笔顺序：q1（60s 处）→ q3（130s 处）→ 回头补 q2（230s 处）。
    // q3 耗时 = 130-60 = 70s；q2 耗时 = 230-130 = 100s（含回看文章的时间，如实计入）。
    const meta = {
      q1: { answeredAt: T0, updatedAt: T0 + 60_000 },
      q2: { answeredAt: T0 + 200_000, updatedAt: T0 + 230_000 },
      q3: { answeredAt: T0 + 120_000, updatedAt: T0 + 130_000 },
    }
    const report = buildExamTimingReport(
      attemptWith([reviewItem(1, 'reading', 'a', T0), reviewItem(2, 'reading', 'b', T0 + 230_000), reviewItem(3, 'reading', 'c', T0 + 130_000)], meta),
    )
    const reading = report.modules.find((module) => module.module === 'reading')
    expect(reading?.perQuestion.find((question) => question.number === 1)?.seconds).toBeNull()
    expect(reading?.perQuestion.find((question) => question.number === 2)?.seconds).toBe(100)
    expect(reading?.perQuestion.find((question) => question.number === 3)?.seconds).toBe(70)
  })

  it('未作答的题：answered=false、不参与估算，也不作为上一题', () => {
    const meta = {
      q1: { answeredAt: T0, updatedAt: T0 + 10_000 },
      q3: { answeredAt: T0 + 10_000, updatedAt: T0 + 70_000 },
    }
    const report = buildExamTimingReport(
      attemptWith([reviewItem(1, 'listening', 'a', T0), reviewItem(2, 'listening', '', T0), reviewItem(3, 'listening', 'c', T0 + 70_000)], meta),
    )
    const listening = report.modules.find((module) => module.module === 'listening')
    const q2 = listening?.perQuestion.find((question) => question.number === 2)
    expect(q2?.answered).toBe(false)
    expect(q2?.seconds).toBeNull()
    // q3 的上一题按落笔顺序是 q1（q2 未作答被跳过）
    expect(listening?.perQuestion.find((question) => question.number === 3)?.seconds).toBe(60)
    expect(listening?.answered).toBe(2)
  })

  it('慢题判定：超过官方节奏 2 倍进入 slowQuestionNumbers', () => {
    // 阅读官方节奏 90s/题，>180s 判慢
    const meta = {
      q1: { answeredAt: T0, updatedAt: T0 + 10_000 },
      q2: { answeredAt: T0 + 10_000, updatedAt: T0 + 10_000 + 200_000 },
      q3: { answeredAt: T0 + 210_000, updatedAt: T0 + 210_000 + 100_000 },
    }
    const report = buildExamTimingReport(
      attemptWith([reviewItem(1, 'reading', 'a', T0), reviewItem(2, 'reading', 'b', T0 + 210_000), reviewItem(3, 'reading', 'c', T0 + 310_000)], meta),
    )
    const reading = report.modules.find((module) => module.module === 'reading')
    expect(reading?.paceSeconds).toBe(OFFICIAL_PACE_SECONDS.reading)
    expect(reading?.slowQuestionNumbers).toEqual([2])
  })

  it('写作/口语没有官方节奏：paceSeconds=null，不判慢题', () => {
    const essay = reviewItem(1, 'writing', 'Essay text', T0)
    const report = buildExamTimingReport(attemptWith([essay], { q1: { answeredAt: T0, updatedAt: T0 + 600_000 } }))
    const writing = report.modules.find((module) => module.module === 'writing')
    expect(writing?.paceSeconds).toBeNull()
    expect(writing?.slowQuestionNumbers).toEqual([])
  })

  it('slowQuestionIdsOf：慢题 ID 集合与时间分配区口径一致（无 answerMeta 为空集）', () => {
    const meta = {
      q1: { answeredAt: T0, updatedAt: T0 + 10_000 },
      q2: { answeredAt: T0 + 10_000, updatedAt: T0 + 10_000 + 200_000 },
      q3: { answeredAt: T0 + 210_000, updatedAt: T0 + 210_000 + 100_000 },
    }
    const review = [reviewItem(1, 'reading', 'a', T0), reviewItem(2, 'reading', 'b', T0 + 210_000), reviewItem(3, 'reading', 'c', T0 + 310_000)]
    expect(slowQuestionIdsOf(attemptWith(review, meta))).toEqual(new Set(['q2']))
    // 无时间元数据的旧记录：空集，不报错
    const legacy = attemptWith(review, {})
    ;(legacy as { answerMeta?: unknown }).answerMeta = undefined
    expect(slowQuestionIdsOf(legacy).size).toBe(0)
  })
})
