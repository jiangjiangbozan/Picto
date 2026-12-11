import { describe, expect, it } from 'vitest'
import {
  DEFAULT_STUDY_CYCLE_SETTINGS,
  MAX_REPEATS,
  normalizeStudyCycleSettings,
  reinforcementStagesForGrade,
} from '@/core/studyCycle'

describe('studyCycle', () => {
  it('默认让忘记/认识完整走多遍，秒懂只保留记忆', () => {
    expect(reinforcementStagesForGrade(1, DEFAULT_STUDY_CYCLE_SETTINGS)).toEqual([
      'form',
      'meaning',
      'spelling',
    ])
    // 认识默认三次：优先保住词义理解和拼写输出，而不是只做较容易的词形题。
    expect(reinforcementStagesForGrade(2, DEFAULT_STUDY_CYCLE_SETTINGS)).toEqual(['meaning', 'spelling'])
    expect(reinforcementStagesForGrade(3, DEFAULT_STUDY_CYCLE_SETTINGS)).toEqual([])
  })

  it('设置成四遍时认识也覆盖全部三种复现', () => {
    const settings = { ...DEFAULT_STUDY_CYCLE_SETTINGS, repeatByGrade: { 1: 4, 2: 4, 3: 1 } }
    expect(reinforcementStagesForGrade(2, settings)).toEqual(['form', 'meaning', 'spelling'])
  })

  it('关闭题型后不会用未启用的题型填充', () => {
    const settings = {
      ...DEFAULT_STUDY_CYCLE_SETTINGS,
      formEnabled: false,
      spellingEnabled: false,
      repeatByGrade: { 1: 4, 2: 3, 3: 1 },
    }
    expect(reinforcementStagesForGrade(1, settings)).toEqual(['meaning'])
    expect(reinforcementStagesForGrade(2, settings)).toEqual(['meaning'])
  })

  it('非法设置被收敛到有效范围', () => {
    const settings = normalizeStudyCycleSettings({
      againRepeats: 99,
      goodRepeats: 0,
      easyRepeats: -3,
      choiceCount: 99,
    })
    expect(settings.repeatByGrade[1]).toBe(MAX_REPEATS)
    expect(settings.repeatByGrade[2]).toBe(1)
    expect(settings.repeatByGrade[3]).toBe(1)
    expect(settings.choiceCount).toBe(6)
  })
})
