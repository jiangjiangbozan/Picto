// 打字练习核心纯函数（第七阶段）：速度与准确率的即时计算，无副作用，便于单测。
// 速度口径与主流打字测试一致（gross WPM）：全部已敲击字符（含错误）÷ 5 ÷ 分钟；
// 准确率 = 正确字符 ÷ 已敲击字符。实时速度用滚动窗口估算，避免首秒尖峰与暂停后的虚假高值。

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

/** 保留 1 位小数的四舍五入，避免浮点尾数（如 5.300000000000001）出现在界面。 */
export function round1(value: number): number {
  return Math.round(value * 10) / 10
}

/**
 * 由已累计的敲击字符数与耗时计算速度指标（用于结束时结算）。
 * gross WPM = 全部敲击字符 ÷ 5 ÷ 分钟；尚未开始（0 分钟）时 WPM 记 0。
 */
export function computeTypingStats(correctChars: number, totalChars: number, elapsedMs: number): TypingStats {
  const minutes = elapsedMs / 60000
  const wpm = minutes > 0 ? round1(totalChars / 5 / minutes) : 0
  const accuracy = totalChars > 0 ? correctChars / totalChars : 0
  return { correctChars, totalChars, wpm, accuracy }
}

/**
 * 实时速度（滚动窗口估算）：取最近 windowMs 内的敲击字符数 ÷ 5 ÷ 窗口时长。
 * - 开始不足一个窗口时，用「实际已过时长（最少 1 秒）」作分母，抑制首秒尖峰；
 * - 停顿超过窗口时长后回落到 0，反映真实节奏而不是全程平均。
 */
export function computeRollingWpm(keystrokeTimes: number[], now: number, windowMs = 5000): number {
  if (keystrokeTimes.length === 0) return 0
  const first = keystrokeTimes[0] ?? now
  const windowStart = now - windowMs
  const inWindow = keystrokeTimes.filter((time) => time >= windowStart)
  if (inWindow.length === 0) return 0
  const effectiveMs = now - first < windowMs ? Math.max(now - first, 1000) : windowMs
  return round1(inWindow.length / 5 / (effectiveMs / 60000))
}

export interface ErrorCharStat {
  char: string
  count: number
}

/** 按错误次数降序取前 limit 个常错字符（同次数按字符排序保证稳定）。 */
export function topErrorChars(counts: Record<string, number> | undefined, limit = 3): ErrorCharStat[] {
  if (!counts) return []
  return Object.entries(counts)
    .filter(([, count]) => count > 0)
    .sort((left, right) => right[1] - left[1] || left[0].localeCompare(right[0]))
    .slice(0, limit)
    .map(([char, count]) => ({ char, count }))
}

const PUNCTUATION = new Set(['.', ',', ';', ':', '!', '?', '"', "'", '(', ')', '-', '“', '”', '‘', '’'])

/** 针对常错字符给出分类型提升建议（空格 / 标点 / 大写 / 字母 / 其他）。 */
export function errorSuggestion(char: string): string {
  if (char === ' ') return '空格错误偏多：单词之间只敲一个空格，逗号句号后先空格再继续，避免连打或漏打。'
  if (PUNCTUATION.has(char)) return `标点「${char}」错误偏多：放慢句尾节奏，看清标点再敲，标点后紧跟一个空格。`
  if (/^[A-Z]$/.test(char)) return `大写「${char}」错误偏多：留意句首与专有名词大写，提前用另一只手的 Shift 键。`
  if (/^[a-z]$/i.test(char)) return `字母「${char}」错误偏多：对它做针对性拼写练习，注意该字母在单词中的常见位置。`
  return `字符「${char}」错误偏多：先放慢速度保证准确，再逐步提速。`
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

/** 平均 WPM 与平均准确率（四舍五入到 1 位小数）。 */
export function computeAverage(
  rows: Array<{ wpm: number; accuracy: number }>,
): { avgWpm: number; avgAccuracy: number } {
  if (rows.length === 0) return { avgWpm: 0, avgAccuracy: 0 }
  const sumWpm = rows.reduce((total, row) => total + row.wpm, 0)
  const sumAccuracy = rows.reduce((total, row) => total + row.accuracy, 0)
  return { avgWpm: round1(sumWpm / rows.length), avgAccuracy: round1(sumAccuracy / rows.length) }
}
