// 机考错题回流（纯函数）：从成绩单快照里取出错题，按模块/题型分组，并生成错题重练卷。
// 需求背景：交卷时 result.review 已经把每道题的作答、标准答案、解析快照下来，
// 但此前没有任何下游消费，做完的套题等于一次性消耗品。这里不新增数据表，
// 直接以「同一题以最近一次作答为准」的口径复用快照，避免把历史错题越滚越多。
import type { ExamAttempt, ExamModule, ExamPaper, ExamQuestionKind, ExamReviewItem } from '@/models/exam'
import { EXAM_KIND_LABELS, EXAM_MODULE_LABELS, isObjectiveKind } from '@/core/exam'

/** 一条错题：把逐题快照与它来自哪次作答摊平，界面不需要再回头查 attempt。 */
export interface WrongItem {
  attemptId: string
  paperId: string
  paperTitle: string
  submittedAt: number
  module: ExamModule
  partTitle: string
  questionId: string
  number: number
  kind: ExamQuestionKind
  prompt: string
  options?: string[]
  response: string
  accepted: string[]
  explanation?: string
}

export interface WrongKindGroup {
  kind: ExamQuestionKind
  label: string
  count: number
}

export interface WrongModuleGroup {
  module: ExamModule
  label: string
  count: number
  kinds: WrongKindGroup[]
}

function toWrongItem(attempt: ExamAttempt, item: ExamReviewItem): WrongItem {
  return {
    attemptId: attempt.id,
    paperId: attempt.paperId,
    paperTitle: attempt.paperTitle,
    submittedAt: attempt.result?.submittedAt ?? attempt.submittedAt ?? attempt.updatedAt,
    module: item.module,
    partTitle: item.partTitle,
    questionId: item.questionId,
    number: item.number,
    kind: item.kind,
    prompt: item.prompt,
    ...(item.options ? { options: item.options } : {}),
    response: item.response,
    accepted: item.accepted,
    ...(item.explanation ? { explanation: item.explanation } : {}),
  }
}

/**
 * 收集当前仍然做错的题：按提交时间倒序扫描，同一题只保留最近一次的结果。
 * 这样「上次错、这次对了」的题会自动从错题本消失，不需要手工清理。
 */
export function collectWrongItems(attempts: ExamAttempt[]): WrongItem[] {
  const ordered = [...attempts]
    .filter((attempt) => attempt.status === 'submitted' && attempt.result)
    .sort((a, b) => (b.result?.submittedAt ?? 0) - (a.result?.submittedAt ?? 0))
  const seen = new Set<string>()
  const wrong: WrongItem[] = []
  for (const attempt of ordered) {
    for (const item of attempt.result?.review ?? []) {
      // 同一题以最近一次作答为准：先占位再判断，做对的题会挡住更早的错题记录。
      if (seen.has(item.questionId)) continue
      seen.add(item.questionId)
      if (item.correct === false) wrong.push(toWrongItem(attempt, item))
    }
  }
  return wrong
}

/** 按模块 → 题型两级分组，模块顺序固定为听力、阅读、写作、口语。 */
export function summarizeWrong(items: WrongItem[]): WrongModuleGroup[] {
  const modules: ExamModule[] = ['listening', 'reading', 'writing', 'speaking']
  return modules
    .map((module) => {
      const scoped = items.filter((item) => item.module === module)
      const kindCounts = new Map<ExamQuestionKind, number>()
      for (const item of scoped) kindCounts.set(item.kind, (kindCounts.get(item.kind) ?? 0) + 1)
      const kinds = [...kindCounts.entries()]
        .map(([kind, count]) => ({ kind, label: EXAM_KIND_LABELS[kind], count }))
        .sort((a, b) => b.count - a.count)
      return { module, label: EXAM_MODULE_LABELS[module], count: scoped.length, kinds }
    })
    .filter((group) => group.count > 0)
}

export interface KindAccuracy {
  module: ExamModule
  moduleLabel: string
  kind: ExamQuestionKind
  kindLabel: string
  correct: number
  total: number
  /** 0–100，保留 1 位小数。 */
  accuracy: number
}

/** 题型正确率：统计已提交的整套作答（错题重练卷题量少，会扭曲正确率，故排除）。 */
export function accuracyByKind(attempts: ExamAttempt[]): KindAccuracy[] {
  const bucket = new Map<string, { module: ExamModule; kind: ExamQuestionKind; correct: number; total: number }>()
  for (const attempt of attempts) {
    if (attempt.status !== 'submitted' || !attempt.result || attempt.origin === 'drill') continue
    for (const item of attempt.result.review) {
      if (!isObjectiveKind(item.kind) || item.correct === undefined) continue
      const key = `${item.module}:${item.kind}`
      const row = bucket.get(key) ?? { module: item.module, kind: item.kind, correct: 0, total: 0 }
      row.total += 1
      if (item.correct) row.correct += 1
      bucket.set(key, row)
    }
  }
  const moduleOrder: ExamModule[] = ['listening', 'reading']
  return [...bucket.values()]
    .map((row) => ({
      module: row.module,
      moduleLabel: EXAM_MODULE_LABELS[row.module],
      kind: row.kind,
      kindLabel: EXAM_KIND_LABELS[row.kind],
      correct: row.correct,
      total: row.total,
      accuracy: row.total > 0 ? Math.round((row.correct / row.total) * 1000) / 10 : 0,
    }))
    .sort(
      (a, b) =>
        moduleOrder.indexOf(a.module) - moduleOrder.indexOf(b.module) ||
        a.accuracy - b.accuracy ||
        b.total - a.total,
    )
}

export interface DrillMeta {
  paperId: string
  title: string
}

/** 重练卷每题预留的作答时长（秒）：听力/阅读客观题各 90 秒，下限 1 分钟。 */
const SECONDS_PER_DRILL_QUESTION = 90

/**
 * 由原套题与错题 ID 生成一份只含错题的重练卷；没有命中任何题目时返回 null。
 * 保留原文章与题组说明，否则阅读题会变成「没有原文的裸题干」。
 */
export function buildDrillPaper(paper: ExamPaper, questionIds: ReadonlySet<string>, meta: DrillMeta): ExamPaper | null {
  const sections = paper.sections
    .map((section) => {
      const parts = section.parts
        .map((part) => {
          const questions = part.questions.filter((question) => questionIds.has(question.id))
          return { ...part, questions }
        })
        .filter((part) => part.questions.length > 0)
      const count = parts.reduce((sum, part) => sum + part.questions.length, 0)
      return {
        ...section,
        durationSeconds: Math.max(60, count * SECONDS_PER_DRILL_QUESTION),
        parts,
      }
    })
    .filter((section) => section.parts.length > 0)
  if (sections.length === 0) return null
  return {
    paperId: meta.paperId,
    version: 1,
    title: meta.title,
    subtitle: '错题重练（仅含客观错题）',
    copyright: '由你的机考错题自动生成，仅存于本机，不随仓库分发。',
    origin: 'drill',
    sections,
  }
}
