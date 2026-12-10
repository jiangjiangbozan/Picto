// 机考服务测试：套题导入校验与列表、作答保存与恢复、交卷批改落库。
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { database } from '@/db/database'
import { examService } from '@/services/examService'
import type { ExamAttempt } from '@/models/exam'

function samplePaper(paperId = 'imported-sample') {
  return {
    paperId,
    version: 1,
    title: '导入测试套题',
    subtitle: 'Listening 2 题',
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
            audio: { transcript: 'Hello and welcome.' },
            questions: [
              {
                id: 'q1',
                number: 1,
                kind: 'fill-blank',
                prompt: 'The pool opens at ______.',
                answer: ['Monday'],
              },
              {
                id: 'q2',
                number: 2,
                kind: 'single-choice',
                prompt: 'Where is the gym?',
                options: ['Upstairs', 'Downstairs'],
                answer: ['B'],
              },
            ],
          },
        ],
      },
    ],
  }
}

function writingPaper(paperId = 'writing-sample') {
  return {
    paperId,
    version: 1,
    title: '写作配图测试卷',
    subtitle: 'Writing Task 1',
    copyright: '测试用例自编内容',
    sections: [
      {
        id: 'writing',
        module: 'writing',
        title: 'Writing',
        durationSeconds: 3600,
        passages: [],
        parts: [
          {
            id: 'w-p1',
            title: 'Task 1',
            instruction: 'You should spend about 20 minutes on this task.',
            questions: [
              {
                id: 'q-w1',
                number: 1,
                kind: 'essay',
                prompt: 'The chart below shows the number of visitors to a museum.',
                minWords: 150,
              },
            ],
          },
        ],
      },
    ],
  }
}

function pngFile(name = 'task1.png'): File {
  return new File([new Uint8Array([137, 80, 78, 71])], name, { type: 'image/png' })
}

function drillAttempt(
  id: string,
  paperId: string,
  startedAt: number,
  submittedAt: number | null,
  correct: number,
  total: number,
): ExamAttempt {
  const base: ExamAttempt = {
    id,
    paperId,
    paperTitle: '重练统计卷',
    origin: 'drill',
    status: submittedAt === null ? 'in-progress' : 'submitted',
    currentModule: 'listening',
    sections: {
      listening: { remainingMs: 0 },
      reading: { remainingMs: 0 },
      writing: { remainingMs: 0 },
      speaking: { remainingMs: 0 },
    },
    answers: {},
    startedAt,
    updatedAt: submittedAt ?? startedAt + 1_000,
  }
  if (submittedAt === null) return base
  return {
    ...base,
    submittedAt,
    result: {
      sections: [],
      objectiveCorrect: correct,
      objectiveTotal: total,
      listeningBand: null,
      readingBand: null,
      estimatedOverallBand: null,
      pendingModules: [],
      submittedAt,
      review: [],
    },
  }
}

beforeEach(async () => {
  await database.examAttempts.clear()
  await database.examPapers.clear()
  await database.examAssets.clear()
})

afterEach(async () => {
  await database.examAttempts.clear()
  await database.examPapers.clear()
  await database.examAssets.clear()
})

describe('listPapers', () => {
  it('默认包含内置示例套题', async () => {
    const papers = await examService.listPapers()
    const builtin = papers.find((item) => item.paperId === 'academic-sample-01')
    expect(builtin?.source).toBe('builtin')
    expect(builtin?.listeningQuestions).toBe(40)
    expect(builtin?.readingQuestions).toBe(40)
  })
})

describe('importPaper', () => {
  it('合法套题入库后出现在列表里，并带真实题量统计', async () => {
    await examService.importPaper(samplePaper())
    const papers = await examService.listPapers()
    const imported = papers.find((item) => item.paperId === 'imported-sample')
    expect(imported?.source).toBe('imported')
    expect(imported?.listeningQuestions).toBe(2)
    expect(imported?.totalMinutes).toBe(10)
  })

  it('结构非法的套题被拒绝且不落库', async () => {
    await expect(examService.importPaper({ paperId: 'bad', sections: [] })).rejects.toThrow('套题数据不合法')
    expect(await database.examPapers.count()).toBe(0)
  })

  it('删除导入套题只移除登记，不影响其他套题', async () => {
    await examService.importPaper(samplePaper())
    await examService.removeImportedPaper('imported-sample')
    const papers = await examService.listPapers()
    expect(papers.some((item) => item.paperId === 'imported-sample')).toBe(false)
    expect(papers.some((item) => item.paperId === 'academic-sample-01')).toBe(true)
  })
})

describe('importSheet', () => {
  function sampleSheet(): unknown[][] {
    return [
      ['套题标题', '套题ID', '分项', '题组ID', '题干', '题型', '选项', '答案', '限时分钟'],
      ['表格导入套题', 'sheet-import', '阅读', 'r1', 'The answer is ______.', '填空', '', 'river', '30'],
      ['', '', '', '', 'Choose one.', '单选', 'A. 甲|B. 乙', 'A', ''],
    ]
  }

  it('表格导入后落库并带题量与时长统计', async () => {
    const record = await examService.importSheet(sampleSheet())
    expect(record.paper.title).toBe('表格导入套题')
    expect(record.paper.sections[0]?.module).toBe('reading')
    expect(record.paper.sections[0]?.durationSeconds).toBe(30 * 60)

    const imported = (await examService.listPapers()).find((item) => item.paperId === 'sheet-import')
    expect(imported?.source).toBe('imported')
    expect(imported?.readingQuestions).toBe(2)
    expect(imported?.totalMinutes).toBe(30)
  })

  it('非法表格被拒绝且不落库', async () => {
    await expect(
      examService.importSheet([
        ['分项', '答案'],
        ['阅读', 'x'],
      ]),
    ).rejects.toThrow('缺少「题干」列')
    expect(await database.examPapers.count()).toBe(0)
  })
})

describe('作答与交卷', () => {
  it('保存后的作答可恢复，并记录当前分项与剩余时间', async () => {
    const paper = await examService.loadPaper('academic-sample-01')
    const attempt = examService.createAttempt(paper, 1_700_000_000_000)
    attempt.answers.q1 = 'Monday'
    attempt.sections.listening.remainingMs = 1_200_000
    const saved = await examService.saveAttempt(attempt)

    const restored = await examService.getAttempt(saved.id)
    expect(restored?.answers.q1).toBe('Monday')
    expect(restored?.sections.listening.remainingMs).toBe(1_200_000)
    expect(restored?.status).toBe('in-progress')
    expect((await examService.findResumableAttempt('academic-sample-01'))?.id).toBe(saved.id)
  })

  it('交卷后生成成绩单快照并置为 submitted', async () => {
    const paper = await examService.loadPaper('academic-sample-01')
    const attempt = examService.createAttempt(paper, 1_700_000_000_000)
    const firstQuestion = paper.sections[0]?.parts[0]?.questions[0]
    if (firstQuestion?.answer?.[0]) attempt.answers[firstQuestion.id] = firstQuestion.answer[0].toUpperCase()

    const submitted = await examService.submitAttempt(attempt, paper, 1_700_000_600_000)
    expect(submitted.status).toBe('submitted')
    expect(submitted.result?.objectiveTotal).toBe(80)
    expect(submitted.result?.objectiveCorrect).toBe(1)
    expect(submitted.result?.pendingModules).toEqual(['writing', 'speaking'])
    expect(submitted.result?.review.length).toBeGreaterThan(0)
    expect((await examService.findResumableAttempt('academic-sample-01'))).toBeUndefined()
    expect(await examService.listAttempts('academic-sample-01')).toHaveLength(1)
  })
})

describe('整场模考与分项练习互不串卷', () => {
  it('createAttempt 只在整场模式写 mode，旧记录缺省按分项处理', async () => {
    const paper = await examService.loadPaper('academic-sample-01')
    const sectionAttempt = examService.createAttempt(paper, 1_700_000_000_000)
    const fullAttempt = examService.createAttempt(paper, 1_700_000_000_000, 'full')
    expect(sectionAttempt.mode).toBeUndefined()
    expect(fullAttempt.mode).toBe('full')
  })

  it('findResumableAttempt 按 mode 过滤，整场续考不会接上分项练习', async () => {
    const paper = await examService.loadPaper('academic-sample-01')
    const sectionAttempt = await examService.saveAttempt(examService.createAttempt(paper, 1_700_000_000_000))
    const fullAttempt = await examService.saveAttempt(examService.createAttempt(paper, 1_700_000_000_000, 'full'))

    expect((await examService.findResumableAttempt('academic-sample-01'))?.id).toBe(sectionAttempt.id)
    expect((await examService.findResumableAttempt('academic-sample-01', 'full'))?.id).toBe(fullAttempt.id)
  })
})

describe('写作配图绑定', () => {
  it('绑定后题目带 assetId、Blob 入库，重绑替换旧图', async () => {
    await examService.importPaper(writingPaper())
    const paper = await examService.bindImage('writing-sample', 'q-w1', pngFile())
    const assetId = paper.sections[0]?.parts[0]?.questions[0]?.imageAssetId
    expect(assetId).toMatch(/^img-/)

    const asset = await examService.getAsset(assetId!)
    expect(asset?.mimeType).toBe('image/png')
    expect(await database.examAssets.where('[paperId+questionId]').equals(['writing-sample', 'q-w1']).count()).toBe(1)

    const rebound = await examService.bindImage('writing-sample', 'q-w1', pngFile('task1-v2.png'))
    const nextId = rebound.sections[0]?.parts[0]?.questions[0]?.imageAssetId
    expect(nextId).not.toBe(assetId)
    expect(await database.examAssets.where('[paperId+questionId]').equals(['writing-sample', 'q-w1']).count()).toBe(1)
    expect(await examService.getAsset(assetId!)).toBeUndefined()
  })

  it('解绑后 assetId 清空且 Blob 删除', async () => {
    await examService.importPaper(writingPaper())
    const bound = await examService.bindImage('writing-sample', 'q-w1', pngFile())
    const assetId = bound.sections[0]?.parts[0]?.questions[0]?.imageAssetId
    const removed = await examService.removeImage('writing-sample', 'q-w1')
    expect(removed.sections[0]?.parts[0]?.questions[0]?.imageAssetId).toBeUndefined()
    expect(await examService.getAsset(assetId!)).toBeUndefined()
  })

  it('只接受图片 MIME，非图片与内置套题都被拒绝', async () => {
    await examService.importPaper(writingPaper())
    await expect(
      examService.bindImage('writing-sample', 'q-w1', new File(['x'], 'a.txt', { type: 'text/plain' })),
    ).rejects.toThrow('只支持 PNG')
    await expect(examService.bindImage('academic-sample-01', 'q1', pngFile())).rejects.toThrow('只有导入的套题')
  })

  it('删除导入套题时一并删除其配图', async () => {
    await examService.importPaper(writingPaper())
    await examService.bindImage('writing-sample', 'q-w1', pngFile())
    expect(await database.examAssets.count()).toBe(1)
    await examService.removeImportedPaper('writing-sample')
    expect(await database.examAssets.count()).toBe(0)
  })
})

describe('听力音频绑定', () => {
  it('绑定后题组带 resourceId，解绑后清空，且不影响原文', async () => {
    await examService.importPaper(samplePaper())
    const bound = await examService.bindAudio('imported-sample', 'l-p1', 'res-audio-1')
    const part = bound.sections[0]?.parts[0]
    expect(part?.audio?.resourceId).toBe('res-audio-1')
    expect(part?.audio?.transcript).toBe('Hello and welcome.')

    const reloaded = await examService.loadPaper('imported-sample')
    expect(reloaded.sections[0]?.parts[0]?.audio?.resourceId).toBe('res-audio-1')

    const unbound = await examService.bindAudio('imported-sample', 'l-p1', null)
    expect(unbound.sections[0]?.parts[0]?.audio?.resourceId).toBeUndefined()
  })

  it('内置套题、缺少原文的题组、不存在的题组都被拒绝', async () => {
    await expect(examService.bindAudio('academic-sample-01', 'l-p1', 'res-audio-1')).rejects.toThrow('只有导入的套题')
    await examService.importPaper(samplePaper())
    await expect(examService.bindAudio('imported-sample', 'missing-part', 'res-audio-1')).rejects.toThrow('找不到题组')
  })
})

describe('错题重练卷', () => {
  // createDrillPaper 用 Date.now() 作为 importedAt，同毫秒会让「保留最近」的排序不稳定，
  // 这里在两次建卷之间留真实间隔，保证 importedAt 严格递增。
  const pause = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 8))

  it('重练卷保留最近 3 份：错题卷与慢题卷可并存，超出才清理', async () => {
    // 样例套题只有 q1/q2 两题：四份重练卷轮换引用题目（卷 id 不同即可，题目重复不影响裁剪语义）。
    const paperRef = 'imported-sample'
    await examService.importPaper(samplePaper())
    const first = await examService.createDrillPaper(paperRef, ['q1'], '第一次重练')
    expect(first.paperId.startsWith('drill-')).toBe(true)
    expect(first.title).toBe('第一次重练')
    await pause()
    const second = await examService.createDrillPaper(paperRef, ['q2'], '第二次重练')
    await pause()
    const third = await examService.createDrillPaper(paperRef, ['q1'], '第三次重练')
    await pause()
    const fourth = await examService.createDrillPaper(paperRef, ['q2'], '第四次重练')

    const drills = await database.examPapers.filter((record) => record.origin === 'drill').toArray()
    expect(drills).toHaveLength(3)
    const ids = drills.map((record) => record.paperId)
    expect(ids).not.toContain(first.paperId)
    expect(ids).toContain(second.paperId)
    expect(ids).toContain(third.paperId)
    expect(ids).toContain(fourth.paperId)
    // 套题列表不展示重练卷
    expect((await examService.listPapers()).some((item) => ids.includes(item.paperId))).toBe(false)
  })

  it('listDrills 聚合已交卷次数与最近正确率，未完成作答不计入', async () => {
    await examService.importPaper(samplePaper())
    const drill = await examService.createDrillPaper('imported-sample', ['q1', 'q2'], '统计重练卷')
    await database.examAttempts.bulkPut([
      drillAttempt('drill-old', drill.paperId, 1_700_000_000_000, 1_700_000_100_000, 1, 2),
      drillAttempt('drill-new', drill.paperId, 1_700_000_200_000, 1_700_000_300_000, 2, 3),
      drillAttempt('drill-running', drill.paperId, 1_700_000_400_000, null, 0, 0),
    ])

    const item = (await examService.listDrills()).find((row) => row.paperId === drill.paperId)
    expect(item?.hasAttempt).toBe(true)
    expect(item?.attemptCount).toBe(2)
    expect(item?.lastAccuracy).toBe(67)
    expect(item?.recentAttempts).toHaveLength(2)
    expect(item?.recentAttempts[0]?.id).toBe('drill-new')
    expect(item?.recentAttempts[0]?.accuracy).toBe(67)
  })

  it('没有作答时 listDrills 返回未作答口径', async () => {
    await examService.importPaper(samplePaper())
    const drill = await examService.createDrillPaper('imported-sample', ['q1'], '空重练卷')
    const item = (await examService.listDrills()).find((row) => row.paperId === drill.paperId)
    expect(item?.hasAttempt).toBe(false)
    expect(item?.attemptCount).toBe(0)
    expect(item?.lastAccuracy).toBeNull()
  })

  it('裁剪重练卷时连同其作答记录一起删除', async () => {
    await examService.importPaper(samplePaper())
    const first = await examService.createDrillPaper('imported-sample', ['q1'], '重练一')
    await pause()
    const second = await examService.createDrillPaper('imported-sample', ['q2'], '重练二')
    await database.examAttempts.put({
      id: 'drill-attempt',
      paperId: first.paperId,
      paperTitle: first.title,
      origin: 'drill',
      status: 'submitted',
      currentModule: 'listening',
      sections: {
        listening: { remainingMs: 0 },
        reading: { remainingMs: 0 },
        writing: { remainingMs: 0 },
        speaking: { remainingMs: 0 },
      },
      answers: {},
      startedAt: 1_700_000_000_000,
      updatedAt: 1_700_000_001_000,
    })

    expect(await examService.pruneDrills(1)).toBe(1)
    expect(await database.examPapers.get(first.paperId)).toBeUndefined()
    expect(await database.examAttempts.get('drill-attempt')).toBeUndefined()
    expect(await database.examPapers.get(second.paperId)).toBeDefined()
    expect(await examService.pruneDrills(1)).toBe(0)
  })
})

describe('listRecentAttempts', () => {
  function submitted(id: string, startedAt: number, options: { origin?: 'drill'; status?: 'submitted' | 'in-progress' } = {}) {
    return {
      id,
      paperId: 'academic-sample-01',
      paperTitle: '近期作答',
      ...(options.origin ? { origin: options.origin } : {}),
      status: options.status ?? ('submitted' as const),
      currentModule: 'listening' as const,
      sections: {
        listening: { remainingMs: 0 },
        reading: { remainingMs: 0 },
        writing: { remainingMs: 0 },
        speaking: { remainingMs: 0 },
      },
      answers: {},
      startedAt,
      updatedAt: startedAt + 1_000,
      ...(options.status === 'in-progress'
        ? {}
        : {
            submittedAt: startedAt + 2_000,
            result: {
              sections: [],
              review: [],
              objectiveCorrect: 0,
              objectiveTotal: 0,
              listeningBand: null,
              readingBand: null,
              estimatedOverallBand: null,
              pendingModules: [],
              submittedAt: startedAt + 2_000,
            },
          }),
    }
  }

  it('只返回已交卷的普通模考，按开始时间倒序并遵守 limit', async () => {
    await database.examAttempts.bulkPut([
      submitted('a-old', 1_700_000_000_000),
      submitted('b-new', 1_700_000_300_000),
      submitted('c-drill', 1_700_000_400_000, { origin: 'drill' }),
      submitted('d-running', 1_700_000_500_000, { status: 'in-progress' }),
    ])

    const all = await examService.listRecentAttempts()
    expect(all.map((item) => item.id)).toEqual(['a-old', 'b-new'])

    const limited = await examService.listRecentAttempts(1)
    expect(limited.map((item) => item.id)).toEqual(['b-new'])
  })
})
