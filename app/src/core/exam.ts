// 机考判分与计时的纯函数（无副作用、不依赖 DOM 与数据库），供页面与测试共用。
// 判分规则：仅客观题自动批改，作答与标准答案都先做“大小写 + 空格 + 标点”归一化再比较；
// 写作 / 口语只记录，不参与分数与 band 计算（产品明确不做 AI 评分）。
import type {
  ExamAttempt,
  ExamModule,
  ExamPaper,
  ExamQuestion,
  ExamQuestionKind,
  ExamResult,
  ExamReviewItem,
  ExamSection,
  ExamSectionScore,
} from '@/models/exam'

export const EXAM_MODULE_ORDER: ExamModule[] = ['listening', 'reading', 'writing', 'speaking']

export const EXAM_MODULE_LABELS: Record<ExamModule, string> = {
  listening: '听力',
  reading: '阅读',
  writing: '写作',
  speaking: '口语',
}

export const EXAM_KIND_LABELS: Record<ExamQuestionKind, string> = {
  'single-choice': '单项选择',
  'fill-blank': '填空',
  'true-false-not-given': '判断题',
  'yes-no-not-given': '观点判断题',
  matching: '匹配题',
  essay: '写作任务',
  speaking: '口语任务',
}

/** 判断题固定选项；判断题与观点判断题的作答值即这三个词。 */
export const JUDGEMENT_OPTIONS = ['TRUE', 'FALSE', 'NOT GIVEN'] as const
export const OPINION_OPTIONS = ['YES', 'NO', 'NOT GIVEN'] as const

const OBJECTIVE_KINDS: ExamQuestionKind[] = [
  'single-choice',
  'fill-blank',
  'true-false-not-given',
  'yes-no-not-given',
  'matching',
]

/** 客观题（自动批改）判定。 */
export function isObjectiveKind(kind: ExamQuestionKind): boolean {
  return OBJECTIVE_KINDS.includes(kind)
}

/** 参与自动评分的分项：听力与阅读。 */
export function isScoredModule(module: ExamModule): boolean {
  return module === 'listening' || module === 'reading'
}

const LISTENING_BAND_TABLE: ReadonlyArray<{ min: number; band: number }> = [
  { min: 39, band: 9 },
  { min: 37, band: 8.5 },
  { min: 35, band: 8 },
  { min: 32, band: 7.5 },
  { min: 30, band: 7 },
  { min: 26, band: 6.5 },
  { min: 23, band: 6 },
  { min: 18, band: 5.5 },
  { min: 16, band: 5 },
  { min: 13, band: 4.5 },
  { min: 11, band: 4 },
  { min: 8, band: 3.5 },
  { min: 6, band: 3 },
  { min: 4, band: 2.5 },
  { min: 2, band: 2 },
  { min: 1, band: 1.5 },
  { min: 0, band: 1 },
]

/** 学术类阅读原始分换算表（40 题口径）。 */
const READING_BAND_TABLE: ReadonlyArray<{ min: number; band: number }> = [
  { min: 39, band: 9 },
  { min: 37, band: 8.5 },
  { min: 35, band: 8 },
  { min: 33, band: 7.5 },
  { min: 30, band: 7 },
  { min: 27, band: 6.5 },
  { min: 23, band: 6 },
  { min: 19, band: 5.5 },
  { min: 15, band: 5 },
  { min: 13, band: 4.5 },
  { min: 10, band: 4 },
  { min: 8, band: 3.5 },
  { min: 6, band: 3 },
  { min: 4, band: 2.5 },
  { min: 2, band: 2 },
  { min: 1, band: 1.5 },
  { min: 0, band: 1 },
]

/**
 * 作答归一化：全角转半角、统一引号与连字符、折叠连续空白、去首尾空白与标点、转小写。
 * 只做“大小写 / 空格 / 标点”三类容错，不做拼写近似与词形还原，避免误判。
 */
export function normalizeExamAnswer(raw: string): string {
  return raw
    .normalize('NFKC')
    .replace(/[\u2018\u2019\u02BC`´]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2010-\u2015]/g, '-')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()
    .replace(/^[\s.,;:!?'"()[\]-]+/, '')
    .replace(/[\s.,;:!?'"()[\]]+$/, '')
}

/** 单题判分：作答为空、或该题不是客观题时一律判错。 */
export function isResponseCorrect(question: ExamQuestion, response: string): boolean {
  if (!isObjectiveKind(question.kind)) return false
  const normalized = normalizeExamAnswer(response)
  if (normalized.length === 0) return false
  return (question.answer ?? []).some((candidate) => normalizeExamAnswer(candidate) === normalized)
}

/** 英文词数统计：以字母/数字串为词，连字符与撇号连接的算一个词。 */
export function countWords(text: string): number {
  const matches = text.match(/[A-Za-z0-9]+(?:['-][A-Za-z0-9]+)*/g)
  return matches ? matches.length : 0
}

/** 计时展示：mm:ss；超过 1 小时为 h:mm:ss。 */
export function formatDuration(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000))
  const hours = Math.floor(totalSeconds / 3600)
  const minutes = Math.floor((totalSeconds % 3600) / 60)
  const seconds = totalSeconds % 60
  const twoDigits = (value: number): string => String(value).padStart(2, '0')
  return hours > 0 ? `${hours}:${twoDigits(minutes)}:${twoDigits(seconds)}` : `${minutes}:${twoDigits(seconds)}`
}

/** 用时展示（成绩单）：x 分 y 秒；不足 1 分钟只显示秒。 */
export function formatSpentTime(ms: number): string {
  const totalSeconds = Math.max(0, Math.round(ms / 1000))
  if (totalSeconds < 60) return `${totalSeconds} 秒`
  return `${Math.floor(totalSeconds / 60)} 分 ${totalSeconds % 60} 秒`
}

/** 非 40 题套题（用户导入）按比例折算到 40 题口径，用于共用官方 band 换算表。 */
export function scaleToForty(correct: number, total: number): number {
  if (total <= 0) return 0
  return Math.min(40, Math.max(0, Math.round((correct / total) * 40)))
}

/** 分项 band 参考换算；写作 / 口语不自动评分，返回 null。 */
export function bandForModule(module: ExamModule, correct: number, total: number): number | null {
  if (!isScoredModule(module) || total <= 0) return null
  const table = module === 'listening' ? LISTENING_BAND_TABLE : READING_BAND_TABLE
  const scaled = scaleToForty(correct, total)
  const hit = table.find((entry) => scaled >= entry.min)
  return hit ? hit.band : null
}

/** 多模块 band 平均值，按雅思规则就近取 0.5（.25 进位），如 6.25 → 6.5。 */
export function averageBand(bands: number[]): number {
  if (bands.length === 0) return 0
  const sum = bands.reduce((total, band) => total + band, 0)
  return Math.round((sum / bands.length) * 2) / 2
}

export interface FlatQuestion {
  partId: string
  partTitle: string
  question: ExamQuestion
}

/** 把分项内的题组摊平成一个有序题目列表，结构便于页面渲染与答题卡导航。 */
export function flattenSection(section: ExamSection): FlatQuestion[] {
  return section.parts.flatMap((part) =>
    part.questions.map((question) => ({ partId: part.id, partTitle: part.title, question })),
  )
}

/** 分项客观题总数（写作/口语为 0）。 */
export function objectiveTotal(section: ExamSection): number {
  return flattenSection(section).filter((item) => isObjectiveKind(item.question.kind)).length
}

/** 已作答题数（空白字符串不算作答）。 */
export function answeredCount(questions: ExamQuestion[], answers: Record<string, string>): number {
  return questions.filter((question) => (answers[question.id] ?? '').trim().length > 0).length
}

export interface SectionGrade {
  correct: number
  total: number
}

/** 单分项客观题判分。写作/口语没有客观题，返回 0/0。 */
export function gradeSection(section: ExamSection, answers: Record<string, string>): SectionGrade {
  let correct = 0
  let total = 0
  for (const item of flattenSection(section)) {
    if (!isObjectiveKind(item.question.kind)) continue
    total += 1
    if (isResponseCorrect(item.question, answers[item.question.id] ?? '')) correct += 1
  }
  return { correct, total }
}

/** 提交时快照逐题回顾，成绩单不再依赖套题文件。 */
export function buildReviewItems(paper: ExamPaper, answers: Record<string, string>): ExamReviewItem[] {
  return paper.sections.flatMap((section) =>
    section.parts.flatMap((part) =>
      part.questions.map((question) => ({
        questionId: question.id,
        number: question.number,
        module: section.module,
        partTitle: part.title,
        kind: question.kind,
        prompt: question.prompt,
        ...(question.options ? { options: [...question.options] } : {}),
        ...(question.imageAssetId === undefined ? {} : { imageAssetId: question.imageAssetId }),
        response: answers[question.id] ?? '',
        accepted: [...(question.answer ?? [])],
        ...(isObjectiveKind(question.kind)
          ? { correct: isResponseCorrect(question, answers[question.id] ?? '') }
          : {}),
        ...(question.explanation ? { explanation: question.explanation } : {}),
      })),
    ),
  )
}

function spentMsOf(section: ExamSection, attempt: ExamAttempt): number {
  const progress = attempt.sections[section.module]
  if (!progress) return 0
  if (typeof progress.spentMs === 'number') return progress.spentMs
  return Math.max(0, section.durationSeconds * 1000 - progress.remainingMs)
}

/** 写作/口语的“只记录”摘要：写作统计词数，口语统计已作答条数。 */
function recordedNote(section: ExamSection, answers: Record<string, string>): string {
  const questions = flattenSection(section).map((item) => item.question)
  if (section.module === 'writing') {
    const words = questions.reduce((total, question) => total + countWords(answers[question.id] ?? ''), 0)
    return `共 ${words} 词（仅记录，未自动评分）`
  }
  return `已作答 ${answeredCount(questions, answers)} 条（仅记录，未自动评分）`
}

function sectionScore(section: ExamSection, attempt: ExamAttempt): ExamSectionScore {
  const grade = gradeSection(section, attempt.answers)
  const spentMs = spentMsOf(section, attempt)
  if (isScoredModule(section.module)) {
    return {
      module: section.module,
      title: section.title,
      correct: grade.correct,
      total: grade.total,
      band: bandForModule(section.module, grade.correct, grade.total),
      spentMs,
      status: 'scored',
    }
  }
  return {
    module: section.module,
    title: section.title,
    correct: 0,
    total: flattenSection(section).length,
    band: null,
    spentMs,
    status: 'recorded',
    note: recordedNote(section, attempt.answers),
  }
}

/**
 * 生成成绩单：客观题判分 + band 参考换算 + 用时 + 逐题回顾。
 * 写作/口语只统计字数与作答条数，不参与 band；因此“参考总分”仅取听力与阅读。
 */
export function buildExamResult(paper: ExamPaper, attempt: ExamAttempt, submittedAt: number): ExamResult {
  const sections = paper.sections.map((section) => sectionScore(section, attempt))
  const scored = sections.filter((section) => section.status === 'scored')
  const listening = sections.find((section) => section.module === 'listening')
  const reading = sections.find((section) => section.module === 'reading')
  const bands = scored.map((section) => section.band).filter((band): band is number => band !== null)
  return {
    sections,
    objectiveCorrect: scored.reduce((total, section) => total + section.correct, 0),
    objectiveTotal: scored.reduce((total, section) => total + section.total, 0),
    listeningBand: listening?.band ?? null,
    readingBand: reading?.band ?? null,
    estimatedOverallBand: bands.length > 0 ? averageBand(bands) : null,
    pendingModules: sections.filter((section) => section.status === 'recorded').map((section) => section.module),
    submittedAt,
    review: buildReviewItems(paper, attempt.answers),
  }
}

/** 分项在卷内的下一项；已是最后一项时返回 null。 */
export function nextModule(paper: ExamPaper, current: ExamModule): ExamModule | null {
  const index = paper.sections.findIndex((section) => section.module === current)
  const next = paper.sections[index + 1]
  return next ? next.module : null
}
