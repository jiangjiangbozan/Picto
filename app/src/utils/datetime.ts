// 时间工具：所有按“天”的边界与展示显式使用业务时区 Asia/Shanghai，
// 不依赖系统 / 浏览器时区（general-agents 1.4）。调度用的时间戳本身为 UTC 毫秒。
export const BUSINESS_TIME_ZONE = 'Asia/Shanghai'

export const DAY_MS = 86_400_000

export interface ZonedParts {
  year: number
  month: number
  day: number
  hour: number
  minute: number
  second: number
}

const partsFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: BUSINESS_TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
})

/** 取某个 UTC 毫秒时间戳在业务时区下的日历字段。 */
export function partsInZone(ts: number): ZonedParts {
  const parts = Object.fromEntries(
    partsFormatter.formatToParts(ts).map((part) => [part.type, part.value]),
  )
  return {
    year: Number(parts.year),
    month: Number(parts.month),
    day: Number(parts.day),
    hour: Number(parts.hour),
    minute: Number(parts.minute),
    second: Number(parts.second),
  }
}

/** 该时刻业务时区相对 UTC 的偏移（毫秒，精度到秒，仅用于按天边界计算）。 */
export function offsetMsAt(ts: number): number {
  const parts = partsInZone(ts)
  const asUtc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second)
  return asUtc - Math.floor(ts / 1000) * 1000
}

/** 业务时区当天 00:00:00 的 UTC 毫秒时间戳。 */
export function startOfToday(now: number): number {
  const parts = partsInZone(now)
  const utcMidnightGuess = Date.UTC(parts.year, parts.month - 1, parts.day)
  let start = utcMidnightGuess - offsetMsAt(utcMidnightGuess)
  // 少数时区存在午夜被跳过的 DST 边界，校正一次；Asia/Shanghai 无夏令时，一次即收敛。
  const check = partsInZone(start)
  if (check.year !== parts.year || check.month !== parts.month || check.day !== parts.day) {
    start = utcMidnightGuess - offsetMsAt(start)
  }
  return start
}

/** 业务时区当天最后一毫秒（用于“今日到期”等含当日边界的统计）。 */
export function endOfToday(now: number): number {
  return startOfToday(now) + DAY_MS - 1
}

/** 纯毫秒加法推进 N 天，不改变时刻的钟表时间。 */
export function addDays(ts: number, days: number): number {
  return ts + days * DAY_MS
}

/** 展示用短时间（业务时区 HH:mm）。 */
export function formatClock(ts: number): string {
  return new Intl.DateTimeFormat('zh-CN', {
    timeZone: BUSINESS_TIME_ZONE,
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(ts)
}

/** 展示用月日（业务时区，如 “12月2日”）。 */
export function formatMonthDay(ts: number): string {
  return new Intl.DateTimeFormat('zh-CN', {
    timeZone: BUSINESS_TIME_ZONE,
    month: 'long',
    day: 'numeric',
  }).format(ts)
}
