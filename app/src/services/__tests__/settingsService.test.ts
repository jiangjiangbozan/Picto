// 设置服务测试：机考字号偏好读写与范围收敛（fake-indexeddb 提供真实 IndexedDB）。
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { database } from '@/db/database'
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
