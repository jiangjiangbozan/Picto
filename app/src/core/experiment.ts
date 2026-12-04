// 图像价值 A/B 对照实验核心纯函数（PRD 1.3）：汇总 A（有图）/B（无图）两组
// 24 小时与 7 日回忆正确率，以及 A 组图片帮助度。只做数据汇总，不写库，便于单测。
import type { RecallLog } from '@/models/learning'
import type { RecallStage } from '@/core/recall'

export interface ExperimentStageRow {
  total: number
  recalled: number
  /** 正确率 0–1；无记录为 0。 */
  rate: number
  /** 样本量是否达到 minSample（不足时不作结论）。 */
  sampleEnough: boolean
}

export interface ExperimentGroupReport {
  /** 实验分组词条数。 */
  size: number
  stages: Record<RecallStage, ExperimentStageRow>
}

export interface ImageHelpfulnessReport {
  /** A 组当前图片的反馈总数。 */
  n: number
  helpful: number
  rate: number
  sampleEnough: boolean
}

export interface ExperimentReport {
  groupA: ExperimentGroupReport
  groupB: ExperimentGroupReport
  aImageHelpfulness: ImageHelpfulnessReport
  minSample: number
}

export const DEFAULT_MIN_SAMPLE = 10

export interface ExperimentReportInput {
  groupAIds: string[]
  groupBIds: string[]
  recallLogs: RecallLog[]
  /** A 组当前图片的反馈（只含 helpful / mismatched 两类）。 */
  aImageFeedback: Array<{ rating: string }>
  minSample?: number
}

export function buildExperimentReport(input: ExperimentReportInput): ExperimentReport {
  const minSample = input.minSample ?? DEFAULT_MIN_SAMPLE
  const groupAIds = new Set(input.groupAIds)
  const groupBIds = new Set(input.groupBIds)

  const groupReport = (ids: Set<string>): ExperimentGroupReport => {
    const stages: Record<RecallStage, ExperimentStageRow> = {
      '24h': { total: 0, recalled: 0, rate: 0, sampleEnough: false },
      '7d': { total: 0, recalled: 0, rate: 0, sampleEnough: false },
    }
    for (const log of input.recallLogs) {
      if (!ids.has(log.entryId)) continue
      const row = stages[log.stage]
      row.total += 1
      if (log.recalled) row.recalled += 1
    }
    for (const stage of Object.keys(stages) as RecallStage[]) {
      const row = stages[stage]
      row.rate = row.total > 0 ? row.recalled / row.total : 0
      row.sampleEnough = row.total >= minSample
    }
    return { size: ids.size, stages }
  }

  const feedback = input.aImageFeedback
  const helpful = feedback.filter((item) => item.rating === 'helpful').length
  const aImageHelpfulness: ImageHelpfulnessReport = {
    n: feedback.length,
    helpful,
    rate: feedback.length > 0 ? helpful / feedback.length : 0,
    sampleEnough: feedback.length >= minSample,
  }

  return { groupA: groupReport(groupAIds), groupB: groupReport(groupBIds), aImageHelpfulness, minSample }
}
