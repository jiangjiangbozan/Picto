// 备考计划测试：锁定日期差、休息日扣减与「考前过完一遍」的反推口径。
import { describe, expect, it } from 'vitest'
import { buildExamPlan, daysBetween, evaluatePlanExecution } from '@/core/plan'

describe('daysBetween', () => {
  it('按日期算整天数，跨月与闰年都正确', () => {
    expect(daysBetween('2026-12-09', '2027-03-06')).toBe(87)
    expect(daysBetween('2028-02-28', '2028-03-01')).toBe(2)
    expect(daysBetween('2027-01-01', '2027-01-01')).toBe(0)
  })

  it('非法日期返回 0，不抛异常', () => {
    expect(daysBetween('not-a-date', '2027-03-06')).toBe(0)
  })
})

describe('buildExamPlan', () => {
  const base = {
    examDate: '2027-03-06',
    today: '2026-12-09',
    totalEntries: 3592,
    startedEntries: 592,
    dailyNewGoal: 10,
    restDays: [],
  }

  it('按剩余词量与剩余天数反推每日下限，并判定当前目标是否够用', () => {
    const plan = buildExamPlan(base)
    expect(plan.daysLeft).toBe(87)
    expect(plan.remainingEntries).toBe(3000)
    expect(plan.requiredPerDay).toBe(Math.ceil(3000 / 87))
    expect(plan.onTrack).toBe(false)
    expect(plan.daysNeeded).toBe(300)
  })

  it('只扣除今天之后的休息日', () => {
    const plan = buildExamPlan({
      ...base,
      restDays: ['2026-12-01', '2026-12-25', '2027-01-01'],
    })
    expect(plan.studyDays).toBe(85)
  })

  it('词已学完时下限为 0 且判定达成，不出现除零', () => {
    const plan = buildExamPlan({ ...base, startedEntries: 3592 })
    expect(plan.remainingEntries).toBe(0)
    expect(plan.requiredPerDay).toBe(0)
    expect(plan.onTrack).toBe(true)
    expect(plan.daysNeeded).toBe(0)
  })

  it('考试日期已过时返回负数天数，交给界面提示改日期', () => {
    const plan = buildExamPlan({ ...base, examDate: '2026-12-01' })
    expect(plan.daysLeft).toBeLessThan(0)
  })
})

describe('evaluatePlanExecution', () => {
  const plan = buildExamPlan({
    examDate: '2027-03-06',
    today: '2026-12-09',
    totalEntries: 3592,
    startedEntries: 592,
    dailyNewGoal: 30,
    restDays: [],
  })

  it('每日目标低于反推下限时按每日目标算，不拿做不到的数压人', () => {
    // requiredPerDay = ceil(3000 / 87) = 35，目标 30 时今天只要求 30。
    expect(plan.requiredPerDay).toBe(35)
    expect(evaluatePlanExecution(plan, 0).target).toBe(30)
  })

  it('已学数达到目标后剩余为 0', () => {
    expect(evaluatePlanExecution(plan, 30)).toEqual({ target: 30, learned: 30, remaining: 0 })
    expect(evaluatePlanExecution(plan, 42).remaining).toBe(0)
  })

  it('剩余词量为 0 时不再催新词', () => {
    const finished = buildExamPlan({
      examDate: '2027-03-06',
      today: '2026-12-09',
      totalEntries: 3592,
      startedEntries: 3592,
      dailyNewGoal: 30,
      restDays: [],
    })
    expect(evaluatePlanExecution(finished, 0)).toEqual({ target: 0, learned: 0, remaining: 0 })
  })

  it('上游传入负数已学数时按 0 处理', () => {
    expect(evaluatePlanExecution(plan, -3)).toEqual({ target: 30, learned: 0, remaining: 30 })
  })
})
