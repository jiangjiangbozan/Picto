// 图像价值实验服务（PRD 1.3 验证落地）：读取 A/B 分组、回忆检查与图片反馈，
// 交给 core/experiment 纯函数汇总。实验对象只有首批 60 词；扩展词不参与对照。
import { database } from '@/db/database'
import { buildExperimentReport, type ExperimentReport } from '@/core/experiment'
import { getExperimentEntryIds, getPack } from '@/packs/environment-60'

export const experimentService = {
  async getReport(): Promise<ExperimentReport> {
    const { groupA, groupB } = getExperimentEntryIds()
    const [recallLogs, feedback] = await Promise.all([
      database.recallLogs.toArray(),
      database.imageFeedback.toArray(),
    ])
    const groupASet = new Set(groupA)
    const imageByEntry = new Map(
      getPack()
        .entries.filter((entry) => groupASet.has(entry.id) && entry.imageFile)
        .map((entry) => [entry.id, entry.imageFile]),
    )
    // 只统计 A 组“当前图片”的反馈（换图前的历史反馈不计入，口径与帮助度统计一致）。
    const aImageFeedback = feedback.filter((item) => groupASet.has(item.entryId) && imageByEntry.get(item.entryId) === item.imageFile)
    return buildExperimentReport({ groupAIds: groupA, groupBIds: groupB, recallLogs, aImageFeedback })
  },
}
