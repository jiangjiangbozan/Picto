// 设置服务测试：机考字号偏好读写与范围收敛（fake-indexeddb 提供真实 IndexedDB）。
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { database } from '@/db/database'
import { DEFAULT_STUDY_CYCLE_SETTINGS } from '@/core/studyCycle'
import { DEFAULT_SRS_POLICY } from '@/core/srs'
import {
  DEFAULT_EXAM_FONT_SIZE,
  MAX_EXAM_FONT_SIZE,
  MIN_EXAM_FONT_SIZE,
  settingsService,
} from '@/services/settingsService'

beforeEach(async () => {
  await database.settings.clear()
})

afterEach(async () => {
  await database.settings.clear()
})

describe('settingsService 机考字号', () => {
  it('未设置时返回默认字号', async () => {
    expect(await settingsService.getExamFontSize()).toBe(DEFAULT_EXAM_FONT_SIZE)
  })

  it('保存后可读回，并收敛到 12–24px', async () => {
    await settingsService.setExamFontSize(18)
    expect(await settingsService.getExamFontSize()).toBe(18)
    await settingsService.setExamFontSize(99)
    expect(await settingsService.getExamFontSize()).toBe(MAX_EXAM_FONT_SIZE)
    await settingsService.setExamFontSize(1)
    expect(await settingsService.getExamFontSize()).toBe(MIN_EXAM_FONT_SIZE)
  })

  it('非法历史值回落默认值', async () => {
    await database.settings.put({ key: 'examFontSize', value: 'large' })
    expect(await settingsService.getExamFontSize()).toBe(DEFAULT_EXAM_FONT_SIZE)
  })
})

describe('settingsService 学习算法', () => {
  it('未设置时返回默认复现与遗忘曲线参数', async () => {
    expect(await settingsService.getStudyCycleSettings()).toEqual(DEFAULT_STUDY_CYCLE_SETTINGS)
    expect(await settingsService.getSrsPolicy()).toEqual(DEFAULT_SRS_POLICY)
  })

  it('保存后读回，并收敛非法复现遍数与间隔', async () => {
    await settingsService.setStudyCycleSettings({
      ...DEFAULT_STUDY_CYCLE_SETTINGS,
      repeatByGrade: { 1: 99, 2: 0, 3: 2 },
      choiceCount: 99,
    })
    expect(await settingsService.getStudyCycleSettings()).toMatchObject({
      repeatByGrade: { 1: 4, 2: 1, 3: 2 },
      choiceCount: 6,
    })

    await settingsService.setSrsPolicy({ againDelayMinutes: 0, goodFirstIntervalDays: 99, easyFirstIntervalDays: 0 })
    expect(await settingsService.getSrsPolicy()).toEqual({
      againDelayMinutes: 1,
      goodFirstIntervalDays: 60,
      easyFirstIntervalDays: 1,
    })
  })

  it('活动词书可持久化并可清除', async () => {
    expect(await settingsService.getActiveStudyBookId()).toBeUndefined()
    await settingsService.setActiveStudyBookId('book-a')
    expect(await settingsService.getActiveStudyBookId()).toBe('book-a')
    await settingsService.clearActiveStudyBookId()
    expect(await settingsService.getActiveStudyBookId()).toBeUndefined()
  })
})
