// 设置读写：只保存用户偏好；默认值集中在此声明，不散落在调用方。
// 设置放 IndexedDB；仅首屏必须同步读取的极少量偏好（如主题）才用 localStorage（PRD 9.2）。
import { database } from '@/db/database'

export const DEFAULT_DAILY_NEW_GOAL = 10

const KEYS = {
  dailyNewGoal: 'dailyNewGoal',
  packVersion: 'packVersion',
} as const

export const settingsService = {
  async getDailyNewGoal(): Promise<number> {
    const row = await database.settings.get(KEYS.dailyNewGoal)
    return typeof row?.value === 'number' && row.value > 0 ? row.value : DEFAULT_DAILY_NEW_GOAL
  },

  async setDailyNewGoal(value: number): Promise<void> {
    await database.settings.put({ key: KEYS.dailyNewGoal, value })
  },

  /** 已记录的词包版本；首次启动返回 undefined。 */
  async getPackVersion(): Promise<number | undefined> {
    const row = await database.settings.get(KEYS.packVersion)
    return typeof row?.value === 'number' ? row.value : undefined
  },

  async setPackVersion(version: number): Promise<void> {
    await database.settings.put({ key: KEYS.packVersion, value: version })
  },
}
