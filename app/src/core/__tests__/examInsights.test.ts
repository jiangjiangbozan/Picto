// 机考错题与趋势测试：锁定「同一题取最近一次」「只统计客观题」「重练卷保留原文」三条口径。
import { describe, expect, it } from 'vitest'
import type { ExamAttempt, ExamPaper, ExamResult, ExamReviewItem } from '@/models/exam'
import { accuracyByKind, buildDrillPaper, collectWrongItems, summarizeWrong } from '@/core/examWrong'
import { bandGap, bandToPercent, buildTrend, moduleProgress, scaledScore } from '@/core/examTrend'

function reviewItem(overrides: Partial<ExamReviewItem> & Pick<ExamReviewItem, 'questionId'>): ExamReviewItem {
  return {
    number: 1,
    module: 'reading',
    partTitle: 'Part 1',
    kind: 'fill-blank',
    prompt: 'The answer is ______.',
    response: 'wrong',
    accepted: ['right'],
    correct: false,
    ...overrides,
  }
}

function attempt(id: string, submittedAt: number, review: ExamReviewItem[], listeningBand = 6, readingBand = 6.5): ExamAttempt {
  const result: ExamResult = {
    sections: [],
    objectiveCorrect: review.filter((item) => item.correct).length,
    objectiveTotal: review.filter((item) => item.correct !== undefined).length,
    listeningBand,
    readingBand,
    estimatedOverallBand: (listeningBand + readingBand) / 2,
    pendingModules: ['writing', 'speaking'],
    submittedAt,
    review,
  }
  return {
    id,
    paperId: `paper-${id}`,
    paperTitle: `套题 ${id}`,
    status: 'submitted',
    currentModule: 'reading',
    sections: {} as ExamAttempt['sections'],
    answers: {},
    startedAt: submittedAt - 1000,
    updatedAt: submittedAt,
    submittedAt,
    result,
  }
}

describe('collectWrongItems', () => {
  it('同一题只保留最近一次结果：后来做对了就从错题本消失', () => {
    const older = attempt('a1', 100, [reviewItem({ questionId: 'q1', correct: false })])
    const newer = attempt('a2', 200, [reviewItem({ questionId: 'q1', correct: true, response: 'right' })])
    expect(collectWrongItems([older, newer])).toEqual([])
  })

  it('写作/口语（correct 为 undefined）不计入错题', () => {
    const record = attempt('a1', 100, [
      reviewItem({ questionId: 'w1', module: 'writing', kind: 'essay', correct: undefined }),
    ])
    expect(collectWrongItems([record])).toEqual([])
  })

  it('摊平后带上来源套题与提交时间，按最近提交排序', () => {
    const older = attempt('a1', 100, [reviewItem({ questionId: 'q1' })])
    const newer = attempt('a2', 200, [reviewItem({ questionId: 'q2', module: 'listening', kind: 'single-choice' })])
    const items = collectWrongItems([older, newer])
    expect(items.map((item) => item.questionId)).toEqual(['q2', 'q1'])
    expect(items[0]).toMatchObject({ paperId: 'paper-a2', paperTitle: '套题 a2', submittedAt: 200 })
  })
})

describe('summarizeWrong / accuracyByKind', () => {
  it('按模块与题型两级计数，空模块不出现', () => {
    const record = attempt('a1', 100, [
      reviewItem({ questionId: 'q1' }),
      reviewItem({ questionId: 'q2' }),
      reviewItem({ questionId: 'q3', module: 'listening', kind: 'single-choice' }),
    ])
    const groups = summarizeWrong(collectWrongItems([record]))
    expect(groups.map((group) => group.label)).toEqual(['听力', '阅读'])
    const reading = groups.find((group) => group.module === 'reading')
    expect(reading?.kinds[0]).toMatchObject({ kind: 'fill-blank', count: 2 })
  })

  it('正确率按模块+题型汇总，最差的排在前面', () => {
    const record = attempt('a1', 100, [
      reviewItem({ questionId: 'q1', correct: true }),
      reviewItem({ questionId: 'q2', correct: false }),
      reviewItem({ questionId: 'q3', kind: 'single-choice', correct: false }),
      reviewItem({ questionId: 'q4', module: 'listening', kind: 'single-choice', correct: true }),
      reviewItem({ questionId: 'q5', module: 'listening', kind: 'single-choice', correct: true }),
    ])
    const rows = accuracyByKind([record])
    const readingFill = rows.find((row) => row.module === 'reading' && row.kind === 'fill-blank')
    expect(readingFill).toMatchObject({ correct: 1, total: 2, accuracy: 50 })
    // 分组按模块顺序（听力在前），模块内按正确率升序：阅读单选 0% 排在阅读填空 50% 之前
    expect(rows[0]?.module).toBe('listening')
    expect(rows.filter((row) => row.module === 'reading').map((row) => row.kind)).toEqual([
      'single-choice',
      'fill-blank',
    ])
  })
})

describe('buildDrillPaper', () => {
  const paper: ExamPaper = {
    paperId: 'p1',
    version: 1,
    title: '原套题',
    subtitle: '',
    copyright: 'test',
    sections: [
      {
        id: 'reading',
        module: 'reading',
        title: 'Reading',
        durationSeconds: 3600,
        passages: [{ id: 'p-a', title: 'Passage 1', paragraphs: ['Body text A.'] }],
        parts: [
          {
            id: 'r-p1',
            title: 'Questions 1–2',
            instruction: 'Complete the notes.',
            passageId: 'p-a',
            questions: [
              { id: 'q1', number: 1, kind: 'fill-blank', prompt: 'One ______', answer: ['a'] },
              { id: 'q2', number: 2, kind: 'fill-blank', prompt: 'Two ______', answer: ['b'] },
            ],
          },
        ],
      },
    ],
  }

  it('只保留命中题目，同时保留文章正文', () => {
    const drill = buildDrillPaper(paper, new Set(['q2']), { paperId: 'drill-1', title: '错题重练' })
    expect(drill?.sections[0]?.passages[0]?.paragraphs).toEqual(['Body text A.'])
    expect(drill?.sections[0]?.parts[0]?.questions.map((question) => question.id)).toEqual(['q2'])
  })

  it('按题量重算分项限时，而不是沿用整套 60 分钟', () => {
    const drill = buildDrillPaper(paper, new Set(['q2']), { paperId: 'drill-1', title: '错题重练' })
    expect(drill?.sections[0]?.durationSeconds).toBe(90)
  })

  it('没有命中任何题目时返回 null，不生成空卷', () => {
    expect(buildDrillPaper(paper, new Set(['nope']), { paperId: 'drill-1', title: '错题重练' })).toBeNull()
  })
})

describe('趋势聚合', () => {
  it('按提交时间升序，未交卷的记录不参与', () => {
    const newer = attempt('a2', 200, [])
    const older = attempt('a1', 100, [])
    const draft: ExamAttempt = { ...attempt('a3', 300, []), status: 'in-progress', submittedAt: undefined }
    const points = buildTrend([newer, older, draft])
    expect(points.map((point) => point.attemptId)).toEqual(['a1', 'a2'])
  })

  it('目标分差距用最近一次的听力+阅读均分，负数表示还差多少', () => {
    const points = buildTrend([attempt('a1', 100, [], 6, 6.5), attempt('a2', 200, [], 6.5, 6.5)])
    const gap = bandGap(points, 7)
    expect(gap.latest).toBe(6.5)
    expect(gap.gap).toBe(-0.5)
    expect(gap.reached).toBe(false)
  })

  it('分项提升幅度只在有两次以上记录时给出', () => {
    const single = moduleProgress(buildTrend([attempt('a1', 100, [], 6, 5.5)]))
    expect(single.find((row) => row.module === 'listening')?.delta).toBeNull()
    const pair = moduleProgress(buildTrend([attempt('a1', 100, [], 6, 5.5), attempt('a2', 200, [], 7, 6)]))
    expect(pair.find((row) => row.module === 'listening')?.delta).toBe(1)
  })

  it('band 坐标与 40 题折算都可直接用于图表', () => {
    expect(bandToPercent(9)).toBe(100)
    expect(bandToPercent(5)).toBe(50)
    const point = buildTrend([attempt('a1', 100, [])])[0]
    expect(point && scaledScore(point)).toBe(0)
  })
})
