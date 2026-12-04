// 打字练习核心纯函数（第七阶段）：速度与准确率的即时计算，无副作用，便于单测。
// 口径：WPM = 正确字符数 ÷ 5 ÷ 分钟（英文打字标准字=5 字符）；准确率 = 正确字符 ÷ 已敲击字符。

export interface TypingStats {
  /** 正确输入的字符数（与目标串前缀匹配的部分）。 */
  correctChars: number
  /** 已敲击的字符总数（含输错后删除重敲的字符）。 */
  totalChars: number
  /** 每分钟正确字数（words per minute）。 */
  wpm: number
  /** 正确字符占比，0–1。 */
  accuracy: number
}

/** 输入串与目标串的连续前缀匹配长度（按字符比较）。 */
export function countMatchedPrefix(typed: string, target: string): number {
  const limit = Math.min(typed.length, target.length)
  let matched = 0
  while (matched < limit && typed[matched] === target[matched]) {
    matched += 1
  }
  return matched
}

/** 单词是否打对：整串相等且大小写不敏感（雅思答题容忍大小写差异）。 */
export function isWordCorrect(typed: string, target: string): boolean {
  return typed.toLowerCase() === target.toLowerCase()
}

/**
 * 单个字符是否打对（用于逐字符着色）：空串或不匹配返回 false。
 * ignoreCase 为 true 时大小写不敏感（单词模式），false 时逐字符严格比对（文章模式，含空格与标点）。
 */
export function isCharMatch(typedChar: string, targetChar: string, ignoreCase: boolean): boolean {
  if (typedChar.length !== 1 || targetChar.length !== 1) return false
  return ignoreCase ? typedChar.toLowerCase() === targetChar.toLowerCase() : typedChar === targetChar
}

/**
 * 由已累计的正确/敲击字符数与耗时计算即时速度指标。
 * 尚未开始（0 分钟）时 WPM 记 0，避免除零。
 */
export function computeTypingStats(correctChars: number, totalChars: number, elapsedMs: number): TypingStats {
  const minutes = elapsedMs / 60000
  const wpm = minutes > 0 ? Math.round((correctChars / 5 / minutes) * 10) / 10 : 0
  const accuracy = totalChars > 0 ? correctChars / totalChars : 0
  return { correctChars, totalChars, wpm, accuracy }
}

/** 平均 WPM 与平均准确率（四舍五入到 1 位小数）。 */
export function computeAverage(
  rows: Array<{ wpm: number; accuracy: number }>,
): { avgWpm: number; avgAccuracy: number } {
  if (rows.length === 0) return { avgWpm: 0, avgAccuracy: 0 }
  const sumWpm = rows.reduce((total, row) => total + row.wpm, 0)
  const sumAccuracy = rows.reduce((total, row) => total + row.accuracy, 0)
  const round1 = (value: number) => Math.round(value * 10) / 10
  return { avgWpm: round1(sumWpm / rows.length), avgAccuracy: round1(sumAccuracy / rows.length) }
}
