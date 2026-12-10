// 机考成绩趋势（纯函数）：把多次作答压成可画折线的点，并给出与目标分的差距。
// 需求背景：剑 17/18/19 共 12 套题做完后，单次成绩单无法回答「有没有进步」。
// 这里只做聚合与算术，图形由页面用内联 SVG 绘制（不引入图表库，保持离线包体积）。
import type { ExamAttempt, ExamModule } from '@/models/exam'
import { EXAM_MODULE_LABELS, isScoredModule, scaleToForty } from '@/core/exam'

export interface TrendPoint {
  attemptId: string
  paperId: string
  paperTitle: string
  submittedAt: number
  listeningBand: number | null
  readingBand: number | null
  /** 听力+阅读的平均 band；两项都缺时为 null。 */
  overallBand: number | null
  objectiveCorrect: number
  objectiveTotal: number
  /** 客观题正确率（0–100，1 位小数），与 band 互为补充。 */
  accuracy: number
}

function trendPoint(attempt: ExamAttempt): TrendPoint {
  const result = attempt.result
  const bands = [result?.listeningBand, result?.readingBand].filter((band): band is number => typeof band === 'number')
  const total = result?.objectiveTotal ?? 0
  const correct = result?.objectiveCorrect ?? 0
  return {
    attemptId: attempt.id,
    paperId: attempt.paperId,
    paperTitle: attempt.paperTitle,
    submittedAt: result?.submittedAt ?? attempt.submittedAt ?? attempt.updatedAt,
    listeningBand: result?.listeningBand ?? null,
    readingBand: result?.readingBand ?? null,
    overallBand: bands.length > 0 ? Math.round((bands.reduce((sum, band) => sum + band, 0) / bands.length) * 2) / 2 : null,
    objectiveCorrect: correct,
    objectiveTotal: total,
    accuracy: total > 0 ? Math.round((correct / total) * 1000) / 10 : 0,
  }
}

/** 按提交时间升序的已提交作答；未交卷与错题重练卷不参与趋势（题量与限时都不可比）。 */
export function buildTrend(attempts: ExamAttempt[]): TrendPoint[] {
  return attempts
    .filter((attempt) => attempt.status === 'submitted' && attempt.result !== undefined && attempt.origin !== 'drill')
    .map(trendPoint)
    .sort((a, b) => a.submittedAt - b.submittedAt)
}

export interface BandGap {
  /** 最近一次（按提交时间）的听力+阅读均分。 */
  latest: number | null
  /** 全部作答的均分。 */
  average: number | null
  /** 最近一次相对目标分的差值：负数表示还差多少。 */
  gap: number | null
  reached: boolean
}

/** 目标分差距：只比较已评分的听力/阅读均分，写作口语没有自动分数不参与。 */
export function bandGap(points: TrendPoint[], target: number): BandGap {
  const bands = points.map((point) => point.overallBand).filter((band): band is number => band !== null)
  if (bands.length === 0) return { latest: null, average: null, gap: null, reached: false }
  const latest = bands[bands.length - 1] ?? null
  const average = Math.round((bands.reduce((sum, band) => sum + band, 0) / bands.length) * 2) / 2
  const gap = latest === null ? null : Math.round((latest - target) * 10) / 10
  return { latest, average, gap, reached: gap !== null && gap >= 0 }
}

export interface ModuleProgress {
  module: ExamModule
  label: string
  /** 最近一次该模块的 band。 */
  latestBand: number | null
  /** 首次与最近一次的差值；只有一次作答时为 null。 */
  delta: number | null
  /** 累计作答次数（该模块有 band 的记录）。 */
  attempts: number
}

/** 各分项从第一次到最近一次的提升幅度，用于「哪一科在动、哪一科卡住」。 */
export function moduleProgress(points: TrendPoint[]): ModuleProgress[] {
  const modules: ExamModule[] = ['listening', 'reading']
  return modules
    .filter(isScoredModule)
    .map((module) => {
      const series = points
        .map((point) => (module === 'listening' ? point.listeningBand : point.readingBand))
        .filter((band): band is number => band !== null)
      const latestBand = series.length > 0 ? (series[series.length - 1] ?? null) : null
      const first = series[0]
      const delta = series.length > 1 && first !== undefined && latestBand !== null ? Math.round((latestBand - first) * 10) / 10 : null
      return { module, label: EXAM_MODULE_LABELS[module], latestBand, delta, attempts: series.length }
    })
}

/** 折线坐标：把 band（1–9）映射到 0–100 的纵向百分比，便于 SVG 直接使用。 */
export function bandToPercent(band: number): number {
  const clamped = Math.min(9, Math.max(1, band))
  return Math.round(((clamped - 1) / 8) * 1000) / 10
}

/** 单次作答的 40 题口径原始分，便于把不同题量的套题放在同一张图上比较。 */
export function scaledScore(point: TrendPoint): number {
  return scaleToForty(point.objectiveCorrect, point.objectiveTotal)
}
