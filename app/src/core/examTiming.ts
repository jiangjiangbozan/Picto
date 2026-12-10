// 时间分配诊断（纯函数）：回答「这场考试的时间花在哪了」。
// 数据来源：作答页在每次作答时写 attempt.answerMeta（首次作答时刻 answeredAt、最后修改时刻 updatedAt）。
// 逐题耗时没有真实的逐题计时器，用「落笔顺序」估算：把已作答的题按最后修改时刻升序排，
// 每题耗时 = 本题落笔时刻 − 上一题落笔时刻。口径固化为测试：
// - 首题（分项内第一次落笔）没有上一题，耗时为 null；
// - 跳题后回头补答、边检查边写都如实计入间隔——这本来就是「花掉的时间」，不虚构、不产生负值；
// - 未作答的题不参与估算，也不作为「上一题」。
// 官方节奏按标准题量口径：听力 30 分钟 40 题（45s/题）、阅读 60 分钟 40 题（90s/题）；
// 导入套题题量不同时该参考值只作粗对照，UI 明示口径。
import { EXAM_MODULE_ORDER } from '@/core/exam'
import type { ExamAttempt, ExamModule, ExamReviewItem } from '@/models/exam'

export const OFFICIAL_PACE_SECONDS: Partial<Record<ExamModule, number>> = {
  listening: 45,
  reading: 90,
}

/** 慢题阈值：超过官方节奏 2 倍视为「时间黑洞」。 */
export const SLOW_QUESTION_MULTIPLIER = 2

export interface QuestionTiming {
  questionId: string
  number: number
  /** 估算耗时（秒）；无法估算（分项首题/未作答/无时间元数据）为 null。 */
  seconds: number | null
  answered: boolean
}

export interface ModuleTiming {
  module: ExamModule
  total: number
  answered: number
  /** 可估算耗时的题数。 */
  estimated: number
  perQuestion: QuestionTiming[]
  /** 已作答且有估算值题目的平均耗时（秒）；无样本为 null。 */
  avgSeconds: number | null
  /** 超过官方节奏 2 倍的题号（升序）。 */
  slowQuestionNumbers: number[]
  /** 官方节奏参考（秒/题）；写作/口语为 null。 */
  paceSeconds: number | null
}

export interface ExamTimingReport {
  /** answerMeta 是否存在且有数据；false 时 UI 显示「未采集」。 */
  available: boolean
  modules: ModuleTiming[]
}

export function buildExamTimingReport(attempt: ExamAttempt): ExamTimingReport {
  const metaRecord = attempt.answerMeta
  const review = attempt.result?.review ?? []
  const available = metaRecord !== undefined && Object.keys(metaRecord).length > 0

  const modules: ModuleTiming[] = EXAM_MODULE_ORDER.map((module) => {
    const meta: Record<string, { answeredAt: number; updatedAt: number }> = metaRecord ?? {}
    const items = review.filter((item) => item.module === module)
    const answered = items.filter((item) => item.response.trim().length > 0)
    // 落笔顺序：已作答且有时间元数据的题，按最后修改时刻升序。
    const answeredInOrder = available
      ? answered
          .filter((item) => meta[item.questionId] !== undefined)
          .sort((a, b) => (meta[a.questionId]?.updatedAt ?? 0) - (meta[b.questionId]?.updatedAt ?? 0))
      : []
    const secondsByQuestion = new Map<string, number>()
    let previousItem: ExamReviewItem | undefined
    for (const item of answeredInOrder) {
      const currentMeta = meta[item.questionId]
      const previousMeta = previousItem === undefined ? undefined : meta[previousItem.questionId]
      if (currentMeta !== undefined && previousMeta !== undefined) {
        const delta = currentMeta.updatedAt - previousMeta.updatedAt
        if (delta > 0) secondsByQuestion.set(item.questionId, Math.round(delta / 1000))
      }
      previousItem = item
    }
    const perQuestion: QuestionTiming[] = items.map((item) => ({
      questionId: item.questionId,
      number: item.number,
      seconds: secondsByQuestion.get(item.questionId) ?? null,
      answered: item.response.trim().length > 0,
    }))
    const usable = perQuestion.filter((item) => item.seconds !== null)
    const paceSeconds = OFFICIAL_PACE_SECONDS[module] ?? null
    const avgSeconds =
      usable.length === 0 ? null : usable.reduce((sum, item) => sum + (item.seconds ?? 0), 0) / usable.length
    const slowQuestionNumbers = usable
      .filter((item) => paceSeconds !== null && (item.seconds ?? 0) > paceSeconds * SLOW_QUESTION_MULTIPLIER)
      .map((item) => item.number)
      .sort((a, b) => a - b)
    return {
      module,
      total: items.length,
      answered: answered.length,
      estimated: usable.length,
      perQuestion,
      avgSeconds,
      slowQuestionNumbers,
      paceSeconds,
    }
  })

  return { available, modules }
}

/**
 * 单次作答的慢题 ID 集合：超过官方节奏 2 倍的客观题（写作/口语无节奏参考，不参与）。
 * 供「慢题专项重练卷」收集；与 buildExamTimingReport 的估算口径完全一致。
 */
export function slowQuestionIdsOf(attempt: ExamAttempt): Set<string> {
  const ids = new Set<string>()
  const report = buildExamTimingReport(attempt)
  for (const module of report.modules) {
    for (const question of module.perQuestion) {
      const pace = module.paceSeconds
      if (pace !== null && question.seconds !== null && question.seconds > pace * SLOW_QUESTION_MULTIPLIER) {
        ids.add(question.questionId)
      }
    }
  }
  return ids
}
