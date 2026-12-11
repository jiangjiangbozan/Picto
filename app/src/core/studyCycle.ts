// 单词学习周期（纯函数）：一次新词学习不是一个翻卡动作，而是一组按记忆难度递进的复现。
// 依据用户需求与间隔重复原则：
// - 记忆卡先由学习者自评“忘记 / 认识 / 秒懂”，自评决定后续复现次数；
// - 复现类型固定为词形辨析、词义辨析、拼写输入，最多再出现三次（合计最多四遍）；
// - 不足四遍时优先保留“词义 → 拼写”，词形辨析服务最弱的记忆，避免砍掉输出性练习；
// - 任何一次复现答错即结束本周期的后续复现，最终按“忘记”重新排期（由调用方落 SRS）。
import type { Grade } from '@/models/learning'

export type ReinforcementStage = 'form' | 'meaning' | 'spelling'

/** 复现类型的固定展示顺序；实际启用子集由评分与设置决定。 */
export const REINFORCEMENT_STAGES: readonly ReinforcementStage[] = ['form', 'meaning', 'spelling']

export const MIN_REPEATS = 1
export const MAX_REPEATS = 4
export const MIN_CHOICE_COUNT = 4
export const MAX_CHOICE_COUNT = 6

/** 学习周期设置：全部可在设置页调整，默认值兼顾“记得住”和每次学习时长。 */
export interface StudyCycleSettings {
  /** 词形辨析开关。 */
  formEnabled: boolean
  /** 词义辨析开关。 */
  meaningEnabled: boolean
  /** 拼写输入开关。 */
  spellingEnabled: boolean
  /** 各评分对应的“单词总出现次数”，包含第一遍记忆，范围 1–4。 */
  repeatByGrade: Record<Grade, number>
  /** 四选一/多选一的选项总数，默认 4。 */
  choiceCount: number
}

export const DEFAULT_STUDY_CYCLE_SETTINGS: StudyCycleSettings = {
  formEnabled: true,
  meaningEnabled: true,
  spellingEnabled: true,
  repeatByGrade: { 1: 4, 2: 3, 3: 1 },
  choiceCount: 4,
}

export interface StudyCycleSettingsInput {
  formEnabled?: unknown
  meaningEnabled?: unknown
  spellingEnabled?: unknown
  againRepeats?: unknown
  goodRepeats?: unknown
  easyRepeats?: unknown
  choiceCount?: unknown
}

function booleanOr(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback
}

function boundedInteger(value: unknown, fallback: number, min: number, max: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback
  return Math.min(max, Math.max(min, Math.round(value)))
}

/** 外部存储值在边界收敛成可信设置；非法字段回落默认值，不把坏值带进学习流程。 */
export function normalizeStudyCycleSettings(input: StudyCycleSettingsInput = {}): StudyCycleSettings {
  return {
    formEnabled: booleanOr(input.formEnabled, DEFAULT_STUDY_CYCLE_SETTINGS.formEnabled),
    meaningEnabled: booleanOr(input.meaningEnabled, DEFAULT_STUDY_CYCLE_SETTINGS.meaningEnabled),
    spellingEnabled: booleanOr(input.spellingEnabled, DEFAULT_STUDY_CYCLE_SETTINGS.spellingEnabled),
    repeatByGrade: {
      1: boundedInteger(input.againRepeats, DEFAULT_STUDY_CYCLE_SETTINGS.repeatByGrade[1], MIN_REPEATS, MAX_REPEATS),
      2: boundedInteger(input.goodRepeats, DEFAULT_STUDY_CYCLE_SETTINGS.repeatByGrade[2], MIN_REPEATS, MAX_REPEATS),
      3: boundedInteger(input.easyRepeats, DEFAULT_STUDY_CYCLE_SETTINGS.repeatByGrade[3], MIN_REPEATS, MAX_REPEATS),
    },
    choiceCount: boundedInteger(
      input.choiceCount,
      DEFAULT_STUDY_CYCLE_SETTINGS.choiceCount,
      MIN_CHOICE_COUNT,
      MAX_CHOICE_COUNT,
    ),
  }
}

/** 已启用的复现类型，保持固定展示顺序。 */
export function enabledReinforcementStages(settings: StudyCycleSettings): ReinforcementStage[] {
  return REINFORCEMENT_STAGES.filter((stage) => {
    if (stage === 'form') return settings.formEnabled
    if (stage === 'meaning') return settings.meaningEnabled
    return settings.spellingEnabled
  })
}

/**
 * 计算本次评分后的复现阶段（不含第一遍记忆）。
 * - 4 遍：词形 → 词义 → 拼写，完整覆盖识别、理解、输出；
 * - 3 遍：词义 → 拼写，优先保住语义理解和主动输出；
 * - 2 遍：词义，先确认不是“看着眼熟但不知道意思”；
 * - 1 遍：不再复现，直接按记忆评分排期。
 * 若用户在设置里关掉某类复现，则从候选里跳过，不会用未启用的题型填充。
 */
export function reinforcementStagesForGrade(grade: Grade, settings: StudyCycleSettings): ReinforcementStage[] {
  const repeat = settings.repeatByGrade[grade]
  const needed = Math.max(0, repeat - 1)
  if (needed === 0) return []

  const enabled = enabledReinforcementStages(settings)
  const priority: ReinforcementStage[] =
    repeat >= 4 ? ['form', 'meaning', 'spelling'] : ['meaning', 'spelling', 'form']
  const selected = priority.filter((stage) => enabled.includes(stage)).slice(0, needed)
  // 按固定展示顺序返回，调用方不需要关心选择优先级。
  return REINFORCEMENT_STAGES.filter((stage) => selected.includes(stage))
}

export function stageLabel(stage: ReinforcementStage): string {
  switch (stage) {
    case 'form':
      return '词形辨析'
    case 'meaning':
      return '词义辨析'
    case 'spelling':
      return '拼写输出'
  }
}
