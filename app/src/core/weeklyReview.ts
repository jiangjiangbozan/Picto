// 周报复盘（纯函数）：把统计页已有的近 7 天数字串成一段可复制的叙事文案。
// 需求背景：数字面板回答「有多少」，复盘文案回答「这一周怎么样、下周注意什么」。
// 只做既有数据的组合叙述，不预测分数、不虚构结论；某项数据缺失时如实说「没有」。
import { DAY_MS } from '@/core/srs'

export interface WeeklyReviewInput {
  /** 复盘基准时刻（UTC 毫秒），一般取现在。 */
  now: number
  /** 近 7 天新学词数。 */
  newLearned: number
  /** 近 7 天复习（评分）次数。 */
  reviewCount: number
  /** 最近一次模考听力+阅读均分（band）；无模考为 null。 */
  examAverage: number | null
  /** 近 7 天打字平均 WPM；无记录为 null。 */
  typingWpm: number | null
  /** 当前连续学习天数（休息日桥接）。 */
  streak: number
  /** 当前每日新词目标。 */
  dailyGoal: number
}

export interface WeeklyReview {
  /** 标题行：近 7 天复盘（含起止日期）。 */
  title: string
  /** 叙事句数组，逐条可读。 */
  lines: string[]
  /** 一条可复制的完整文案（标题 + 句子，以换行连接）。 */
  text: string
}

/** 业务时区（Asia/Shanghai）下的 YYYY-MM-DD。 */
function toDayString(at: number): string {
  // 中国无夏令时，单次固定偏移 +8h 即可与 UTC 日期对齐（D1 口径）。
  const shifted = new Date(at + 8 * 3600_000)
  const pad = (value: number): string => String(value).padStart(2, '0')
  return `${shifted.getFullYear()}-${pad(shifted.getMonth() + 1)}-${pad(shifted.getDate())}`
}

/**
 * 业务时区下当周的周一日期（YYYY-MM-DD），作为历史周报的幂等键。
 * 周一为一周之首： shifted.getDay() 0=周日 … 6=周六，偏移 (day + 6) % 7 得到距周一的天数。
 */
export function weekStartOf(now: number): string {
  const shifted = new Date(now + 8 * 3600_000)
  const day = shifted.getUTCDay()
  const mondayShift = (day + 6) % 7
  const mondayUtc = Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate()) - mondayShift * 86_400_000
  return toDayString(mondayUtc - 8 * 3600_000)
}

/** 按与目标的差距给出新学词的一句评价；不夸奖也不施压，只陈述事实与差距。 */
function describeNewWords(learned: number, goal: number): string {
  const expected = Math.max(0, goal * 7)
  if (learned === 0) return `本周没有学新词；当前每日目标是 ${goal} 个，一周约需 ${expected} 个。`
  if (learned >= expected) {
    return `本周新学 ${learned} 个词，达到每日 ${goal} 个的周目标（${expected}）。`
  }
  return `本周新学 ${learned} 个词，距每日 ${goal} 个的周目标（${expected}）还差 ${expected - learned} 个。`
}

/** 按复习量给出提示：低于新词量说明复习欠账。 */
function describeReviews(reviewCount: number, newLearned: number): string {
  if (reviewCount === 0) return '本周没有任何复习评分——到期卡片会持续积压。'
  if (newLearned > 0 && reviewCount < newLearned) {
    return `本周复习评分 ${reviewCount} 次，低于新学量，注意别让复习债务累积。`
  }
  return `本周复习评分 ${reviewCount} 次，复习节奏跟得上学习量。`
}

export function buildWeeklyReview(input: WeeklyReviewInput): WeeklyReview {
  const start = toDayString(input.now - 6 * DAY_MS)
  const end = toDayString(input.now)
  const lines: string[] = [describeNewWords(input.newLearned, input.dailyGoal)]
  lines.push(describeReviews(input.reviewCount, input.newLearned))
  if (input.examAverage !== null) {
    lines.push(`最近一次模考听力+阅读均分 ${input.examAverage.toFixed(1)}。`)
  } else {
    lines.push('本周没有模考记录；建议每周至少做一次分项练习。')
  }
  if (input.typingWpm !== null) {
    lines.push(`打字练习平均 ${input.typingWpm.toFixed(1)} WPM。`)
  }
  lines.push(
    input.streak > 0
      ? `已连续学习 ${input.streak} 天（休息日不计入中断）。`
      : '当前没有连续学习记录，从今天恢复也不迟。',
  )
  const title = `近 7 天复盘（${start} 至 ${end}）`
  return { title, lines, text: [title, ...lines].join('\n') }
}
