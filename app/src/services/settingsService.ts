// 设置读写：只保存用户偏好；默认值集中在此声明，不散落在调用方。
// 设置放 IndexedDB；仅首屏必须同步读取的极少量偏好（如主题）才用 localStorage（PRD 9.2）。
import { database } from '@/db/database'
import {
  normalizeStudyCycleSettings,
  type StudyCycleSettings,
  type StudyCycleSettingsInput,
} from '@/core/studyCycle'
import { normalizeSrsPolicy, type SrsPolicy } from '@/core/srs'

export const DEFAULT_DAILY_NEW_GOAL = 10
/** 打字练习默认目标速度（WPM）；用户可在打字入口页自行调整。 */
export const DEFAULT_TYPING_GOAL_WPM = 30
/** 本地文件夹自动备份默认间隔（分钟）；仅在已绑定文件夹且应用打开时生效。 */
export const DEFAULT_AUTO_SAVE_MINUTES = 5
/** 打字练习单轮时长上限默认值（分钟），最大 60。 */
export const DEFAULT_TYPING_DURATION_MINUTES = 30
export const MAX_TYPING_DURATION_MINUTES = 60
/** 机考模拟正文默认字号（px），用户可在作答页自由调节。 */
export const DEFAULT_EXAM_FONT_SIZE = 16
export const MIN_EXAM_FONT_SIZE = 12
export const MAX_EXAM_FONT_SIZE = 24

const KEYS = {
  dailyNewGoal: 'dailyNewGoal',
  packVersion: 'packVersion',
  restDays: 'restDays',
  newCardsPaused: 'newCardsPaused',
  imagesEnabled: 'imagesEnabled',
  typingGoalWpm: 'typingGoalWpm',
  typingDurationMinutes: 'typingDurationMinutes',
  typingRacerEnabled: 'typingRacerEnabled',
  examFontSize: 'examFontSize',
  autoPlayAudio: 'autoPlayAudio',
  libraryFolderBinding: 'libraryFolderBinding',
  folderBinding: 'folderBinding',
  autoSaveMinutes: 'autoSaveMinutes',
  autoMediaSaveMinutes: 'autoMediaSaveMinutes',
  lastAutoSave: 'lastAutoSave',
  lastAutoMediaSave: 'lastAutoMediaSave',
  lastManualExport: 'lastManualExport',
  lastMediaExportAt: 'lastMediaExportAt',
  onboarded: 'onboarded',
  reminderEnabled: 'reminderEnabled',
  examDate: 'examDate',
  targetBand: 'targetBand',
  activeStudyBookId: 'activeStudyBookId',
  studyCycleSettings: 'studyCycleSettings',
  srsPolicy: 'srsPolicy',
} as const

/** 目标 band 默认 7：六级 441 的底子按 6.5–7 设目标更现实，用户可改。 */
export const DEFAULT_TARGET_BAND = 7
export const MIN_TARGET_BAND = 4
export const MAX_TARGET_BAND = 9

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

  /** 打字练习单轮时长上限（分钟，1-60）；0/非法值回落默认 30 分钟。 */
  async getTypingDurationMinutes(): Promise<number> {
    const row = await database.settings.get(KEYS.typingDurationMinutes)
    return typeof row?.value === 'number' && row.value > 0 && row.value <= MAX_TYPING_DURATION_MINUTES
      ? row.value
      : DEFAULT_TYPING_DURATION_MINUTES
  },

  async setTypingDurationMinutes(value: number): Promise<void> {
    await database.settings.put({ key: KEYS.typingDurationMinutes, value })
  },

  /** 打字竞速模式（配速员在后方实时追赶）；默认开启。 */
  async getTypingRacerEnabled(): Promise<boolean> {
    const row = await database.settings.get(KEYS.typingRacerEnabled)
    return row?.value !== false
  },

  async setTypingRacerEnabled(enabled: boolean): Promise<void> {
    await database.settings.put({ key: KEYS.typingRacerEnabled, value: enabled })
  },

  /** 机考正文号（12–24px）；非法值回落默认 16px。 */
  async getExamFontSize(): Promise<number> {
    const row = await database.settings.get(KEYS.examFontSize)
    return typeof row?.value === 'number' && row.value >= MIN_EXAM_FONT_SIZE && row.value <= MAX_EXAM_FONT_SIZE
      ? row.value
      : DEFAULT_EXAM_FONT_SIZE
  },

  async setExamFontSize(value: number): Promise<void> {
    const bounded = Math.min(MAX_EXAM_FONT_SIZE, Math.max(MIN_EXAM_FONT_SIZE, Math.round(value)))
    await database.settings.put({ key: KEYS.examFontSize, value: bounded })
  },

  /** 学习卡片自动播放发音；默认开启，可在设置页关闭。 */
  async getAutoPlayAudio(): Promise<boolean> {
    const row = await database.settings.get(KEYS.autoPlayAudio)
    return row?.value !== false
  },

  async setAutoPlayAudio(enabled: boolean): Promise<void> {
    await database.settings.put({ key: KEYS.autoPlayAudio, value: enabled })
  },

  /** 绑定的资料文件夹句柄（资料库自动同步用，与备份文件夹分开存放）。 */
  async getLibraryFolderBinding(): Promise<FileSystemDirectoryHandle | undefined> {
    const row = await database.settings.get(KEYS.libraryFolderBinding)
    return row?.value instanceof FileSystemDirectoryHandle ? row.value : undefined
  },

  async setLibraryFolderBinding(handle: FileSystemDirectoryHandle): Promise<void> {
    await database.settings.put({ key: KEYS.libraryFolderBinding, value: handle })
  },

  async clearLibraryFolderBinding(): Promise<void> {
    await database.settings.delete(KEYS.libraryFolderBinding)
  },

  /** 自动备份间隔（分钟）；0 = 关闭。负值或非法值回落默认值。 */
  async getAutoSaveMinutes(): Promise<number> {
    const row = await database.settings.get(KEYS.autoSaveMinutes)
    return typeof row?.value === 'number' && row.value >= 0 ? row.value : DEFAULT_AUTO_SAVE_MINUTES
  },

  async setAutoSaveMinutes(value: number): Promise<void> {
    await database.settings.put({ key: KEYS.autoSaveMinutes, value })
  },

  /** 媒体自动备份间隔（分钟）；默认 0 = 关闭，避免大包悄悄写满磁盘。 */
  async getAutoMediaSaveMinutes(): Promise<number> {
    const row = await database.settings.get(KEYS.autoMediaSaveMinutes)
    return typeof row?.value === 'number' && row.value >= 0 ? row.value : 0
  },

  async setAutoMediaSaveMinutes(value: number): Promise<void> {
    await database.settings.put({ key: KEYS.autoMediaSaveMinutes, value })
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

  async getLastAutoMediaSave(): Promise<{ at: number; status: 'ok' | 'error' | 'permission'; detail?: string } | undefined> {
    const row = await database.settings.get(KEYS.lastAutoMediaSave)
    if (typeof row?.value !== 'object' || row.value === null) return undefined
    const value = row.value as { at?: unknown; status?: unknown; detail?: unknown }
    if (typeof value.at !== 'number') return undefined
    if (value.status !== 'ok' && value.status !== 'error' && value.status !== 'permission') return undefined
    return { at: value.at, status: value.status, detail: typeof value.detail === 'string' ? value.detail : undefined }
  },

  async setLastAutoMediaSave(result: { at: number; status: 'ok' | 'error' | 'permission'; detail?: string }): Promise<void> {
    await database.settings.put({ key: KEYS.lastAutoMediaSave, value: result })
  },

  /** 最近一次手动导出 JSON 备份的时刻；用于备份健康判定（与自动保存取较新者）。 */
  async getLastManualExport(): Promise<number | undefined> {
    const row = await database.settings.get(KEYS.lastManualExport)
    return typeof row?.value === 'number' && row.value > 0 ? row.value : undefined
  },

  async setLastManualExport(at: number): Promise<void> {
    await database.settings.put({ key: KEYS.lastManualExport, value: at })
  },

  /** 最近一次媒体备份包导出时刻；备份健康据此提示「录音换机不可恢复」风险。 */
  async getLastMediaExport(): Promise<number | undefined> {
    const row = await database.settings.get(KEYS.lastMediaExportAt)
    return typeof row?.value === 'number' && row.value > 0 ? row.value : undefined
  },

  async setLastMediaExport(at: number): Promise<void> {
    await database.settings.put({ key: KEYS.lastMediaExportAt, value: at })
  },

  /** 新手引导是否已展示过（P2）：展示过（含跳过）就不再打扰。 */
  async getOnboarded(): Promise<boolean> {
    const row = await database.settings.get(KEYS.onboarded)
    return row?.value === true
  },

  /** 到期提醒开关（本地 Notification，默认关）。 */
  async getReminderEnabled(): Promise<boolean> {
    const row = await database.settings.get(KEYS.reminderEnabled)
    return row?.value === true
  },

  async setReminderEnabled(enabled: boolean): Promise<void> {
    await database.settings.put({ key: KEYS.reminderEnabled, value: enabled })
  },

  async setOnboarded(): Promise<void> {
    await database.settings.put({ key: KEYS.onboarded, value: true })
  },

  /** 考试日期（'YYYY-MM-DD'，业务时区）；未设置返回 undefined，首页据此决定是否展示倒计时。 */
  async getExamDate(): Promise<string | undefined> {
    const row = await database.settings.get(KEYS.examDate)
    return isString(row?.value) && /^\d{4}-\d{2}-\d{2}$/.test(row.value) ? row.value : undefined
  },

  async setExamDate(date: string | undefined): Promise<void> {
    if (date === undefined) {
      await database.settings.delete(KEYS.examDate)
      return
    }
    await database.settings.put({ key: KEYS.examDate, value: date })
  },

  /** 目标 band：超出 4–9 或非 0.5 倍数视为非法，回落默认值。 */
  async getTargetBand(): Promise<number> {
    const row = await database.settings.get(KEYS.targetBand)
    const value = row?.value
    if (typeof value !== 'number') return DEFAULT_TARGET_BAND
    if (value < MIN_TARGET_BAND || value > MAX_TARGET_BAND) return DEFAULT_TARGET_BAND
    return Math.round(value * 2) / 2
  },

  async setTargetBand(value: number): Promise<void> {
    await database.settings.put({ key: KEYS.targetBand, value: Math.round(value * 2) / 2 })
  },

  /** 当前学习计划绑定的词书；未设置时返回 undefined，由计划服务按既有卡片推断。 */
  async getActiveStudyBookId(): Promise<string | undefined> {
    const row = await database.settings.get(KEYS.activeStudyBookId)
    return isString(row?.value) && row.value.trim() !== '' ? row.value : undefined
  },

  async setActiveStudyBookId(bookId: string): Promise<void> {
    await database.settings.put({ key: KEYS.activeStudyBookId, value: bookId })
  },

  async clearActiveStudyBookId(): Promise<void> {
    await database.settings.delete(KEYS.activeStudyBookId)
  },

  /** 多阶段学习设置；坏值在边界收敛，设置页与学习流程拿到的都是可信结构。 */
  async getStudyCycleSettings(): Promise<StudyCycleSettings> {
    const row = await database.settings.get(KEYS.studyCycleSettings)
    const value = typeof row?.value === 'object' && row.value !== null ? (row.value as StudyCycleSettingsInput) : {}
    return normalizeStudyCycleSettings(value)
  },

  async setStudyCycleSettings(settings: StudyCycleSettings): Promise<void> {
    const normalized = normalizeStudyCycleSettings({
      formEnabled: settings.formEnabled,
      meaningEnabled: settings.meaningEnabled,
      spellingEnabled: settings.spellingEnabled,
      againRepeats: settings.repeatByGrade[1],
      goodRepeats: settings.repeatByGrade[2],
      easyRepeats: settings.repeatByGrade[3],
      choiceCount: settings.choiceCount,
    })
    await database.settings.put({
      key: KEYS.studyCycleSettings,
      value: {
        formEnabled: normalized.formEnabled,
        meaningEnabled: normalized.meaningEnabled,
        spellingEnabled: normalized.spellingEnabled,
        againRepeats: normalized.repeatByGrade[1],
        goodRepeats: normalized.repeatByGrade[2],
        easyRepeats: normalized.repeatByGrade[3],
        choiceCount: normalized.choiceCount,
      },
    })
  },

  /** 遗忘曲线参数；当前只暴露“忘记重试”和“认识/秒懂首次间隔”，其余沿用 SimpleSrsV1。 */
  async getSrsPolicy(): Promise<SrsPolicy> {
    const row = await database.settings.get(KEYS.srsPolicy)
    const value = typeof row?.value === 'object' && row.value !== null ? (row.value as Partial<SrsPolicy>) : {}
    return normalizeSrsPolicy(value)
  },

  async setSrsPolicy(policy: SrsPolicy): Promise<void> {
    await database.settings.put({ key: KEYS.srsPolicy, value: normalizeSrsPolicy(policy) })
  },
}
