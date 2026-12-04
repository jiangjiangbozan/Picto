// 设置读写：只保存用户偏好；默认值集中在此声明，不散落在调用方。
// 设置放 IndexedDB；仅首屏必须同步读取的极少量偏好（如主题）才用 localStorage（PRD 9.2）。
import { database } from '@/db/database'

export const DEFAULT_DAILY_NEW_GOAL = 10
/** 打字练习默认目标速度（WPM）；用户可在打字入口页自行调整。 */
export const DEFAULT_TYPING_GOAL_WPM = 30
/** 本地文件夹自动备份默认间隔（分钟）；仅在已绑定文件夹且应用打开时生效。 */
export const DEFAULT_AUTO_SAVE_MINUTES = 5

const KEYS = {
  dailyNewGoal: 'dailyNewGoal',
  packVersion: 'packVersion',
  restDays: 'restDays',
  newCardsPaused: 'newCardsPaused',
  imagesEnabled: 'imagesEnabled',
  typingGoalWpm: 'typingGoalWpm',
  folderBinding: 'folderBinding',
  autoSaveMinutes: 'autoSaveMinutes',
  lastAutoSave: 'lastAutoSave',
} as const

function isString(value: unknown): value is string {
  return typeof value === 'string'
}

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

  /** 计划休息日（'YYYY-MM-DD' 集合）；不补签、不因休息日中断连续学习统计。 */
  async getRestDays(): Promise<Set<string>> {
    const row = await database.settings.get(KEYS.restDays)
    const values = Array.isArray(row?.value) ? row.value.filter(isString) : []
    return new Set(values)
  },

  async setRestDays(dates: string[]): Promise<void> {
    await database.settings.put({ key: KEYS.restDays, value: [...new Set(dates)].sort() })
  },

  /** 暂停新词：为真时所有模式都不塞新词（PRD 6.3“暂停新词”）。 */
  async getNewCardsPaused(): Promise<boolean> {
    const row = await database.settings.get(KEYS.newCardsPaused)
    return row?.value === true
  },

  async setNewCardsPaused(paused: boolean): Promise<void> {
    await database.settings.put({ key: KEYS.newCardsPaused, value: paused })
  },

  /** 关闭场景图片（PRD 4.6 省流量）；默认开启。 */
  async getImagesEnabled(): Promise<boolean> {
    const row = await database.settings.get(KEYS.imagesEnabled)
    return row?.value !== false
  },

  async setImagesEnabled(enabled: boolean): Promise<void> {
    await database.settings.put({ key: KEYS.imagesEnabled, value: enabled })
  },

  /** 打字练习目标速度（WPM）；非正数视为未设置，回落默认值。 */
  async getTypingGoalWpm(): Promise<number> {
    const row = await database.settings.get(KEYS.typingGoalWpm)
    return typeof row?.value === 'number' && row.value > 0 ? row.value : DEFAULT_TYPING_GOAL_WPM
  },

  async setTypingGoalWpm(value: number): Promise<void> {
    await database.settings.put({ key: KEYS.typingGoalWpm, value })
  },

  /** 自动备份间隔（分钟）；0 = 关闭。负值或非法值回落默认值。 */
  async getAutoSaveMinutes(): Promise<number> {
    const row = await database.settings.get(KEYS.autoSaveMinutes)
    return typeof row?.value === 'number' && row.value >= 0 ? row.value : DEFAULT_AUTO_SAVE_MINUTES
  },

  async setAutoSaveMinutes(value: number): Promise<void> {
    await database.settings.put({ key: KEYS.autoSaveMinutes, value })
  },

  /** 绑定的本地文件夹句柄（File System Access API）；句柄可结构化克隆进 IndexedDB。 */
  async getFolderBinding(): Promise<FileSystemDirectoryHandle | undefined> {
    const row = await database.settings.get(KEYS.folderBinding)
    return row?.value instanceof FileSystemDirectoryHandle ? row.value : undefined
  },

  async setFolderBinding(handle: FileSystemDirectoryHandle): Promise<void> {
    await database.settings.put({ key: KEYS.folderBinding, value: handle })
  },

  async clearFolderBinding(): Promise<void> {
    await database.settings.delete(KEYS.folderBinding)
  },

  async getLastAutoSave(): Promise<{ at: number; status: 'ok' | 'error' | 'permission'; detail?: string } | undefined> {
    const row = await database.settings.get(KEYS.lastAutoSave)
    if (typeof row?.value !== 'object' || row.value === null) return undefined
    const value = row.value as { at?: unknown; status?: unknown; detail?: unknown }
    if (typeof value.at !== 'number') return undefined
    if (value.status !== 'ok' && value.status !== 'error' && value.status !== 'permission') return undefined
    return { at: value.at, status: value.status, detail: typeof value.detail === 'string' ? value.detail : undefined }
  },

  async setLastAutoSave(result: { at: number; status: 'ok' | 'error' | 'permission'; detail?: string }): Promise<void> {
    await database.settings.put({ key: KEYS.lastAutoSave, value: result })
  },
}
