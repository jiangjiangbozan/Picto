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

/** 打字区可编辑缓冲区：typed 逐位置记录已输入字符（null 为未输入），cursor 为当前光标位置。 */
export interface TypingBuffer {
  typed: Array<string | null>
  cursor: number
}

/** 初始化与目标等长的空缓冲区，光标在最左侧。 */
export function createTypingBuffer(length: number): TypingBuffer {
  return { typed: Array.from({ length }, () => null), cursor: 0 }
}

/** 把光标限制在 [0, length] 内（越界、小数、NaN 都收敛到合法位置）。 */
export function clampCursor(cursor: number, length: number): number {
  if (!Number.isFinite(cursor)) return 0
  return Math.min(Math.max(Math.trunc(cursor), 0), Math.max(0, length))
}

/** 光标平移（左右方向键）：只改位置，不改输入内容。 */
export function moveCursor(buffer: TypingBuffer, delta: number): number {
  return clampCursor(buffer.cursor + delta, buffer.typed.length)
}

/** 在光标处写入字符（覆盖原字符），光标右移一位；到末尾时不再写入。 */
export function insertCharAt(buffer: TypingBuffer, char: string): TypingBuffer {
  if (char.length !== 1 || buffer.cursor >= buffer.typed.length) return buffer
  const typed = [...buffer.typed]
  typed[buffer.cursor] = char
  return { typed, cursor: clampCursor(buffer.cursor + 1, typed.length) }
}

/** Backspace 删除光标左侧字符并左移光标；Delete 删除光标处字符，光标不动。 */
export function deleteAt(buffer: TypingBuffer, backward: boolean): TypingBuffer {
  const typed = [...buffer.typed]
  let cursor = buffer.cursor
  if (backward) {
    if (cursor === 0) return buffer
    cursor -= 1
  }
  if (cursor >= typed.length || typed[cursor] === null) return buffer
  typed[cursor] = null
  return { typed, cursor }
}

/** 已输入位置数（文章模式进度）。 */
export function countFilled(buffer: TypingBuffer): number {
  return buffer.typed.reduce((total, char) => total + (char === null ? 0 : 1), 0)
}

/** 缓冲区是否全部输入且与目标一致（单词模式忽略大小写）。 */
export function isBufferCorrect(buffer: TypingBuffer, target: string, ignoreCase: boolean): boolean {
  const chars = [...target]
  if (buffer.typed.length !== chars.length) return false
  return chars.every((ch, index) => {
    const typed = buffer.typed[index]
    if (typed === null || typed === undefined) return false
    return ignoreCase ? typed.toLowerCase() === ch.toLowerCase() : typed === ch
  })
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

// ---------- 竞速追赶模式（动态对手配速与逼近状态机） ----------

/** 竞速局面：用于界面给出明确但克制的领先/逼近/反超提示。idle 表示双方都在起点。 */
export type ChaseStatus = 'idle' | 'won' | 'lost' | 'ahead' | 'closing' | 'chasing' | 'overtaken'

/** 对手相对玩家当前速度的趋势。 */
export type ChaseTrend = 'gaining' | 'steady' | 'losing'

/** 对手在一次计时 tick 后的连续运动状态（chars 保留小数，避免逐帧跳动）。 */
export interface RivalMotion {
  chars: number
  wpm: number
  trend: ChaseTrend
}

export interface RacerState {
  /** 玩家进度 0–1（按已填字符 / 总字符）。 */
  playerProgress: number
  /** 竞争者进度 0–1。 */
  rivalProgress: number
  /** 竞争者已“打”的字符数（封顶在总长）。 */
  rivalChars: number
  /** 玩家是否领先。 */
  playerAhead: boolean
  /** 领先（正）/落后（负）的百分点，保留 1 位小数。 */
  gapPercent: number
  /** 当前局面（领先 / 逼近 / 被反超 / 已分胜负）。 */
  status: ChaseStatus
  /** 对手相对玩家的速度趋势。 */
  trend: ChaseTrend
  /** 对手本 tick 的实际配速。 */
  rivalWpm: number
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

/**
 * 推进对手：橡皮筋配速让对手真的会追赶——玩家领先越多，对手加速越明显；
 * 玩家慢下来或停手时**不拖慢对手**（否则“你一停手对手也停”，追赶感消失），
 * 只有明显落后时才轻微放缓（最多 -4 WPM），避免差距无限拉大。
 * 配速同时参考玩家实时速度，使快打字与慢打字都能保持压力。
 * 单 tick 限时 2 秒，防止切后台后瞬间冲线。
 */
export function advanceRival(
  currentChars: number,
  totalLength: number,
  deltaMs: number,
  baseWpm: number,
  playerWpm: number,
  gapPercent: number,
): RivalMotion {
  const total = Math.max(totalLength, 1)
  const current = clamp(currentChars, 0, total)
  const base = Math.max(1, baseWpm)
  const player = Math.max(0, playerWpm)
  const seconds = clamp(deltaMs, 0, 2000) / 1000
  const adaptation = Math.max(0, player - base) * 0.3
  const catchUp = gapPercent >= 0 ? Math.min(12, gapPercent * 0.8) : Math.max(-4, gapPercent * 0.2)
  const wpm = round1(clamp(base + adaptation + catchUp, base * 0.7, Math.max(base * 1.5, player * 1.05)))
  const chars = Math.min(total, current + (wpm * 5 * seconds) / 60)
  const trend: ChaseTrend = wpm > player + 2 ? 'gaining' : wpm < player - 2 ? 'losing' : 'steady'
  return { chars, wpm, trend }
}

/** 由玩家填充数与对手连续进度得出完整竞速局面。 */
export function computeRacerProgress(playerFilled: number, totalLength: number, motion: RivalMotion): RacerState {
  const total = Math.max(totalLength, 1)
  const playerProgress = clamp(playerFilled / total, 0, 1)
  const rivalProgress = clamp(motion.chars / total, 0, 1)
  const gapPercent = round1((playerProgress - rivalProgress) * 100)
  let status: ChaseStatus
  if (playerProgress >= 1) status = 'won'
  else if (rivalProgress >= 1) status = 'lost'
  else if (playerProgress <= 0 && rivalProgress <= 0) status = 'idle'
  else if (gapPercent < -2) status = 'overtaken'
  else if (gapPercent >= 6) status = 'ahead'
  else if (gapPercent >= 0) status = 'closing'
  else status = 'chasing'
  return {
    playerProgress,
    rivalProgress,
    rivalChars: motion.chars,
    playerAhead: gapPercent >= 0,
    gapPercent,
    status,
    trend: motion.trend,
    rivalWpm: motion.wpm,
  }
}

/**
 * 对手还要多久追上（秒）：仅当对手在玩家后方且配速确实更快时有意义。
 * 速度差小于 0.5 WPM 视为追不上（极小差值会算出无意义的几十倍时长），返回 null。
 */
export function estimateCatchUpSeconds(
  playerFilled: number,
  rivalChars: number,
  playerWpm: number,
  rivalWpm: number,
): number | null {
  const gapChars = playerFilled - rivalChars
  if (gapChars <= 0) return null
  const speedGap = rivalWpm - playerWpm
  if (speedGap <= 0.5) return null
  const charsPerSecond = (speedGap * 5) / 60
  return Math.max(1, Math.ceil(gapChars / charsPerSecond))
}

// ---------- 配速员台词（会说话但不打扰：状态优先、固定轮换） ----------

export type CoachTone = 'neutral' | 'success' | 'warn' | 'danger'

export interface CoachContext {
  /** 是否已敲下第一个字（未开始不进入任何追赶判断）。 */
  started: boolean
  /** 本轮是否已结束。 */
  finished: boolean
  /** 结束时是否胜出。 */
  won: boolean
  /** 距上次敲击的秒数，用于识别长时间停手。 */
  idleSec: number
  /** 换句种子：界面按「经过秒数 ÷ 7」传入，同一时段台词稳定，避免每帧变脸。 */
  seed: number
}

export interface CoachLine {
  text: string
  tone: CoachTone
}

const START_LINES = [
  '敲下第一个字就开始计时，我按你的目标配速跟在后面。',
  '准备好就开打；我会贴着你的节奏追。',
]
const IDLE_LINES = [
  '手停了一会儿；先找回节奏，一个字一个字来。',
  '别急着一次打对整句，先把当前这个词打完。',
]
const AHEAD_LINES = [
  '节奏很稳，我暂时追不上，别为了更快打乱准确率。',
  '保持这个速度就行，剩下的交给时间。',
]
const CLOSING_LINES = [
  '我就在你后面，保持现在的节奏，别回头。',
  '就快贴上来了，专注手上这个词。',
]
const CHASING_LINES = [
  '我在你前面一点，稳住准确率，两个词就能追回来。',
  '差距不大，先别提速，把错字改掉更划算。',
]
const OVERTAKEN_LINES = [
  '我超过去了；先降一点速度，把准确率拉回来再追。',
  '被反超不代表输，先把这一句打顺。',
]
const RIVAL_DONE_LINES = [
  '我先到终点了，你继续打完，成绩照常计入。',
  '这轮我先冲线；把剩下的部分打完，记录一样有效。',
]
const WON_LINES = ['你先到终点，这轮我认输。', '收工，成绩是你的。']
const LOST_LINES = [
  '这轮我先到；下次把准确率提上来就能反超。',
  '我先冲线了，但你的记录已经保存。',
]

function pickLine(pool: readonly string[], seed: number): string {
  return pool[Math.abs(Math.trunc(seed)) % pool.length] ?? pool[0] ?? ''
}

/**
 * 配速员台词：结束 > 未开始 > 停手 > 局面，单向优先级保证同一时刻只有一句话。
 * 台词只陈述事实与下一步动作，不用感叹号堆情绪。
 */
export function racerCoach(state: RacerState, context: CoachContext): CoachLine {
  const seed = context.seed
  if (context.finished) {
    return context.won
      ? { text: pickLine(WON_LINES, seed), tone: 'success' }
      : { text: pickLine(LOST_LINES, seed), tone: 'neutral' }
  }
  if (!context.started) return { text: pickLine(START_LINES, seed), tone: 'neutral' }
  if (context.idleSec >= 6) return { text: pickLine(IDLE_LINES, seed), tone: 'warn' }
  switch (state.status) {
    case 'lost':
      return { text: pickLine(RIVAL_DONE_LINES, seed), tone: 'neutral' }
    case 'overtaken':
      return { text: pickLine(OVERTAKEN_LINES, seed), tone: 'danger' }
    case 'closing':
      return { text: pickLine(CLOSING_LINES, seed), tone: 'warn' }
    case 'chasing':
      return { text: pickLine(CHASING_LINES, seed), tone: 'warn' }
    default:
      return { text: pickLine(AHEAD_LINES, seed), tone: 'success' }
  }
}

/** 竞速实时评论：明确告知距离与趋势，但避免制造焦虑。 */
export function racerComment(state: RacerState): string {
  const distance = Math.abs(state.gapPercent).toFixed(1)
  switch (state.status) {
    case 'idle':
      return '双方都在起点；敲下第一个字就开始。'
    case 'won':
      return '你先到终点，胜利属于你！'
    case 'lost':
      return '对手先到终点；把文章打完照样会计入成绩。'
    case 'overtaken':
      return `已被反超 ${distance}%，先稳住准确率，再追一个身位。`
    case 'closing':
      return `对手逼近到 ${distance}% 以内，保持节奏别停。`
    case 'ahead':
      return `领先 ${distance}%，对手正在加速追赶。`
    case 'chasing':
      return `落后 ${distance}%，对手就在前面，稳住就能追上。`
  }
}
