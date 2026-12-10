// 备考计划（纯函数）：把「考试日期 + 未学词量 + 每日目标」换算成可执行的数字。
// 需求背景：首页此前只报「今日到期 N / 建议新词 M」，不回答「按这个速度来得及吗」。
// 这里只做算术，不预测分数：band 换算表是官方口径的参考值，不能反推「背完就能到 7」。

/** YYYY-MM-DD 解析成 UTC 零点，只用日期差，避免本地时区与夏令时干扰。 */
function toUtcDay(date: string): number {
  const [year, month, day] = date.split('-').map((part) => Number(part))
  if (!year || !month || !day) return Number.NaN
  return Date.UTC(year, month - 1, day)
}

/** 两个 YYYY-MM-DD 之间的整天数（后者 - 前者）；日期非法返回 0。 */
export function daysBetween(from: string, to: string): number {
  const start = toUtcDay(from)
  const end = toUtcDay(to)
  if (Number.isNaN(start) || Number.isNaN(end)) return 0
  return Math.round((end - start) / 86_400_000)
}

export interface ExamPlanInput {
  /** 考试日期 YYYY-MM-DD（业务时区）。 */
  examDate: string
  /** 今天 YYYY-MM-DD（业务时区）。 */
  today: string
  /** 词库总量。 */
  totalEntries: number
  /** 已进入学习计划的词量（有卡片即算学过）。 */
  startedEntries: number
  /** 当前每日新词目标。 */
  dailyNewGoal: number
  /** 计划休息日（YYYY-MM-DD），只统计今天之后的部分。 */
  restDays: string[]
}

export interface ExamPlan {
  /** 距考试剩余天数；考试当天为 0，已过期为负数。 */
  daysLeft: number
  /** 尚未开始的词量。 */
  remainingEntries: number
  /** 扣除休息日后可用的学习天数（至少 1）。 */
  studyDays: number
  /** 按剩余词量与可用天数反推的每日新词下限。 */
  requiredPerDay: number
  dailyNewGoal: number
  /** 当前目标是否足以在考前过完一遍。 */
  onTrack: boolean
  /** 按当前目标学完剩余词量需要多少天；无剩余词时为 0。 */
  daysNeeded: number
}

/**
 * 生成备考计划。
 * - 已过考试日期时不报错，返回负数天数，由界面提示改日期；
 * - 休息日只扣「今天之后」的部分，已过去的休息日不影响剩余可用天数；
 * - 反推值向上取整，宁可每天多 1 个词，也不要最后一天补 40 个。
 */
export function buildExamPlan(input: ExamPlanInput): ExamPlan {
  const daysLeft = daysBetween(input.today, input.examDate)
  const remainingEntries = Math.max(0, input.totalEntries - input.startedEntries)
  const restLeft = input.restDays.filter((day) => day > input.today && day <= input.examDate).length
  const studyDays = Math.max(1, daysLeft - restLeft)
  const requiredPerDay = remainingEntries === 0 ? 0 : Math.ceil(remainingEntries / studyDays)
  return {
    daysLeft,
    remainingEntries,
    studyDays,
    requiredPerDay,
    dailyNewGoal: input.dailyNewGoal,
    onTrack: remainingEntries === 0 || input.dailyNewGoal >= requiredPerDay,
    daysNeeded: remainingEntries === 0 ? 0 : Math.ceil(remainingEntries / Math.max(1, input.dailyNewGoal)),
  }
}

/** 今日执行进度：计划说「该学多少」，这里回答「今天实际学了多少、还差多少」。 */
export interface PlanExecution {
  /** 今天应学的新词数：取「当前每日目标」与「反推下限」中较小者。 */
  target: number
  /** 今天已学的新词数（由调用方按首次评分口径统计）。 */
  learned: number
  /** 还差多少；已达标为 0。 */
  remaining: number
}

/**
 * 计算今日执行进度。
 * - 计划要求低于每日目标时按计划要求算，避免「目标 30、计划 12」时永远显示落后；
 * - 剩余词量为 0 时目标为 0，不再催新词；
 * - 传入的已学数若为负按 0 处理，防止上游统计错误把界面算成负数。
 */
export function evaluatePlanExecution(plan: ExamPlan, learnedToday: number): PlanExecution {
  const target = Math.min(plan.dailyNewGoal, plan.requiredPerDay)
  const learned = Math.max(0, learnedToday)
  return { target, learned, remaining: Math.max(0, target - learned) }
}
