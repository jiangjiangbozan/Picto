// 图像价值实验核心测试：分组回忆率、样本不足标记与图片帮助度口径。
import { describe, expect, it } from 'vitest'
import { buildExperimentReport, DEFAULT_MIN_SAMPLE } from '@/core/experiment'
import type { RecallLog } from '@/models/learning'

const A = ['a1', 'a2', 'a3']
const B = ['b1', 'b2', 'b3']

function recallLog(entryId: string, stage: '24h' | '7d', recalled: boolean): RecallLog {
  return {
    id: `${entryId}-${stage}`,
    entryId,
    stage,
    recalled,
    firstReviewedAt: 1_000,
    checkedAt: 2_000,
  }
}

describe('buildExperimentReport', () => {
  it('按组与阶段汇总回忆正确率', () => {
    const report = buildExperimentReport({
      groupAIds: A,
      groupBIds: B,
      recallLogs: [
        recallLog('a1', '24h', true),
        recallLog('a2', '24h', false),
        recallLog('b1', '24h', true),
        recallLog('b1', '7d', true),
      ],
      aImageFeedback: [],
    })
    expect(report.groupA.stages['24h']).toMatchObject({ total: 2, recalled: 1, rate: 0.5 })
    expect(report.groupB.stages['24h']).toMatchObject({ total: 1, recalled: 1, rate: 1 })
    expect(report.groupB.stages['7d']).toMatchObject({ total: 1, recalled: 1 })
  })

  it('无记录阶段速率为 0 且标记样本不足', () => {
    const report = buildExperimentReport({ groupAIds: A, groupBIds: B, recallLogs: [], aImageFeedback: [] })
    for (const stage of ['24h', '7d'] as const) {
      expect(report.groupA.stages[stage].total).toBe(0)
      expect(report.groupA.stages[stage].rate).toBe(0)
      expect(report.groupA.stages[stage].sampleEnough).toBe(false)
    }
  })

  it('样本量达到阈值才标记 sampleEnough', () => {
    const logs = Array.from({ length: DEFAULT_MIN_SAMPLE }, (_, i) => recallLog('a1', '24h', i % 2 === 0))
    const report = buildExperimentReport({ groupAIds: A, groupBIds: B, recallLogs: logs, aImageFeedback: [] })
    expect(report.groupA.stages['24h'].sampleEnough).toBe(true)
    expect(report.groupA.stages['7d'].sampleEnough).toBe(false)
  })

  it('只统计组内词条，其他词条记录不串组', () => {
    const report = buildExperimentReport({
      groupAIds: A,
      groupBIds: B,
      recallLogs: [recallLog('other', '24h', true)],
      aImageFeedback: [],
    })
    expect(report.groupA.stages['24h'].total).toBe(0)
    expect(report.groupB.stages['24h'].total).toBe(0)
  })

  it('A 组图片帮助度：按 helpful 占比计算并标记样本', () => {
    const feedback = [
      { rating: 'helpful' },
      { rating: 'helpful' },
      { rating: 'mismatched' },
    ]
    const report = buildExperimentReport({
      groupAIds: A,
      groupBIds: B,
      recallLogs: [],
      aImageFeedback: feedback,
    })
    expect(report.aImageHelpfulness).toMatchObject({ n: 3, helpful: 2 })
    expect(report.aImageHelpfulness.rate).toBeCloseTo(2 / 3)
    expect(report.aImageHelpfulness.sampleEnough).toBe(false)
  })
})
