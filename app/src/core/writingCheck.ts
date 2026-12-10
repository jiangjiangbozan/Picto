// 写作离线诊断（纯函数，不依赖模型与网络）：给雅思写作做「体检」，不做评分。
// 需求背景：机考写作此前只有总词数，写完没有任何反馈。产品明确不做 AI 评分
// （用户未授权任何大模型），因此这里只统计可解释的客观指标，帮助定位结构问题，
// 不产出 band、也不冒充考官的判断。
import { countWords } from '@/core/exam'
import { splitSentences } from '@/core/sentence'

/** 常见连接词/话语标记：按字面出现计数，多词短语优先匹配，避免 "in addition" 被算两次。 */
const CONNECTIVES = [
  'in addition',
  'for example',
  'for instance',
  'on the other hand',
  'in contrast',
  'as a result',
  'in conclusion',
  'to sum up',
  'in general',
  'however',
  'therefore',
  'moreover',
  'furthermore',
  'consequently',
  'nevertheless',
  'whereas',
  'although',
  'because',
  'since',
  'thus',
  'hence',
  'firstly',
  'secondly',
  'finally',
  'overall',
  'while',
]

/** 重复词统计时排除的功能词：它们高频是正常的，不构成用词单一的证据。 */
const STOPWORDS = new Set([
  'about', 'after', 'again', 'against', 'also', 'although', 'among', 'another', 'because', 'been',
  'before', 'being', 'between', 'both', 'could', 'does', 'doing', 'during', 'each', 'from', 'further',
  'have', 'having', 'here', 'into', 'itself', 'just', 'more', 'most', 'much', 'must', 'only', 'other',
  'over', 'same', 'should', 'since', 'some', 'such', 'than', 'that', 'their', 'them', 'then', 'there',
  'these', 'they', 'this', 'those', 'through', 'under', 'until', 'very', 'were', 'what', 'when', 'where',
  'which', 'while', 'will', 'with', 'would', 'your', 'yours', 'there', 'however', 'therefore', 'because',
])

/** 超长句阈值：40 词以上在雅思写作里通常意味着从句堆叠、可读性下降。 */
const LONG_SENTENCE_WORDS = 40

export type WritingCheckStatus = 'good' | 'warn' | 'info'

export interface WritingCheckItem {
  key: string
  label: string
  /** 展示值，已格式化（如 "182 词"、占 12.5%）。 */
  value: string
  status: WritingCheckStatus
  /** 面向考生的下一动作，一句话。 */
  hint: string
}

export interface RepeatedWord {
  word: string
  count: number
}

export interface WritingCheckReport {
  words: number
  paragraphs: number
  sentences: number
  avgSentenceWords: number
  longSentenceRatio: number
  connectiveCount: number
  connectiveDensity: number
  repeatedWords: RepeatedWord[]
  /** Task 1：是否出现 overview 类信号表达。 */
  hasOverview: boolean
  /** Task 2：首段是否出现立场表达。 */
  hasPosition: boolean
  items: WritingCheckItem[]
}

/** 各检查项的取舍：Task 1 与 Task 2 的结构要求不同，阈值分开给。 */
interface TaskProfile {
  minParagraphs: number
  needsOverview: boolean
  needsPosition: boolean
}

const TASK_PROFILES: Record<1 | 2, TaskProfile> = {
  1: { minParagraphs: 3, needsOverview: true, needsPosition: false },
  2: { minParagraphs: 4, needsOverview: false, needsPosition: true },
}

const OVERVIEW_PATTERN = /\b(overall|in general|it is clear that|broadly speaking)\b/i
const POSITION_PATTERN =
  /\b(i (strongly )?(believe|think|argue|agree|disagree)|in my (view|opinion)|this essay (will )?(argue|discuss|examine)|i would (argue|say))\b/i

/** 把文本切成段落；空行与单独空行都算分隔，连续空行折叠。 */
export function splitParagraphs(text: string): string[] {
  return text
    .split(/\n+/)
    .map((paragraph) => paragraph.trim())
    .filter((paragraph) => paragraph.length > 0)
}

/** 连接词出现次数：多词短语先把命中区间抹掉，避免 "in addition" 叠加计数 "while" 之类。 */
function countConnectives(lowerText: string): number {
  let remaining = lowerText
  let count = 0
  for (const phrase of CONNECTIVES) {
    const hits = remaining.split(phrase).length - 1
    if (hits === 0) continue
    count += hits
    remaining = remaining.split(phrase).join(' ')
  }
  return count
}

/** 高频实词：长度 ≥4、非功能词、出现 ≥3 次，取前 5 个。 */
export function findRepeatedWords(text: string): RepeatedWord[] {
  const counts = new Map<string, number>()
  for (const match of text.toLowerCase().match(/[a-z][a-z'-]{3,}/g) ?? []) {
    if (STOPWORDS.has(match)) continue
    counts.set(match, (counts.get(match) ?? 0) + 1)
  }
  return [...counts.entries()]
    .filter(([, count]) => count >= 3)
    .map(([word, count]) => ({ word, count }))
    .sort((a, b) => b.count - a.count || a.word.localeCompare(b.word))
    .slice(0, 5)
}

/** 句均词数与超长句占比；没有句子时都为 0。 */
function sentenceStats(sentences: string[]): { avg: number; longRatio: number } {
  if (sentences.length === 0) return { avg: 0, longRatio: 0 }
  const lengths = sentences.map((sentence) => countWords(sentence))
  const total = lengths.reduce((sum, value) => sum + value, 0)
  const long = lengths.filter((value) => value > LONG_SENTENCE_WORDS).length
  return {
    avg: Math.round((total / sentences.length) * 10) / 10,
    longRatio: Math.round((long / sentences.length) * 1000) / 10,
  }
}

function ratioValue(value: number): string {
  return `${value.toFixed(1)}%`
}

/** 生成检查项：每条都给出「当前值 + 判断 + 下一步」，不出现分数。 */
function buildItems(report: Omit<WritingCheckReport, 'items'>, minWords: number, profile: TaskProfile): WritingCheckItem[] {
  const items: WritingCheckItem[] = [
    {
      key: 'words',
      label: '词数',
      value: `${report.words} 词`,
      status: report.words >= minWords ? 'good' : 'warn',
      hint:
        report.words >= minWords
          ? '达到最低字数要求。'
          : `低于最低要求 ${minWords} 词，先补足内容再谈结构。`,
    },
    {
      key: 'paragraphs',
      label: '段落数',
      value: `${report.paragraphs} 段`,
      status: report.paragraphs >= profile.minParagraphs ? 'good' : 'warn',
      hint:
        report.paragraphs >= profile.minParagraphs
          ? '分段清晰。'
          : `建议至少 ${profile.minParagraphs} 段：每个主体段只承担一个中心论点。`,
    },
    {
      key: 'sentence',
      label: '句均词数',
      value: `${report.avgSentenceWords} 词`,
      status: report.avgSentenceWords >= 12 && report.avgSentenceWords <= 24 ? 'good' : 'info',
      hint:
        report.avgSentenceWords < 12
          ? '句子偏短偏碎，尝试用从句或分词结构合并相邻短句。'
          : report.avgSentenceWords > 24
            ? '句子偏长，拆成两句更容易读。'
            : '句长适中。',
    },
    {
      key: 'long-sentence',
      label: '超长句占比',
      value: ratioValue(report.longSentenceRatio),
      status: report.longSentenceRatio <= 20 ? 'good' : 'warn',
      hint:
        report.longSentenceRatio <= 20
          ? '长句比例可控。'
          : `超过 ${LONG_SENTENCE_WORDS} 词的句子占 ${ratioValue(report.longSentenceRatio)}，优先拆分它们。`,
    },
    {
      key: 'connective',
      label: '连接词',
      value: `${report.connectiveCount} 处 · 每百词 ${report.connectiveDensity}`,
      status: report.connectiveDensity >= 0.8 ? 'good' : 'warn',
      hint:
        report.connectiveDensity >= 0.8
          ? '衔接密度正常，注意别只用 however 一个。'
          : '衔接偏少，段落之间与句子之间各补一处逻辑连接。',
    },
    {
      key: 'repeat',
      label: '高频重复词',
      value: report.repeatedWords.length
        ? report.repeatedWords.map((item) => `${item.word}×${item.count}`).join('、')
        : '无明显重复',
      status: report.repeatedWords.length === 0 ? 'good' : 'info',
      hint:
        report.repeatedWords.length === 0
          ? '用词重复度低。'
          : '这些词出现 3 次以上，用同义替换各换掉一处即可，不必全换。',
    },
  ]
  if (profile.needsOverview) {
    items.push({
      key: 'overview',
      label: 'Overview',
      value: report.hasOverview ? '已出现' : '未检测到',
      status: report.hasOverview ? 'good' : 'warn',
      hint: report.hasOverview
        ? '概述句已就位。'
        : 'Task 1 必须有概述段：用 overall / in general 概括最主要的 2 个趋势或差异。',
    })
  }
  if (profile.needsPosition) {
    items.push({
      key: 'position',
      label: '立场句',
      value: report.hasPosition ? '已出现' : '未检测到',
      status: report.hasPosition ? 'good' : 'warn',
      hint: report.hasPosition
        ? '首段有明确立场。'
        : '首段缺少立场表达：用 I believe / this essay argues 直接给出观点。',
    })
  }
  return items
}

/**
 * 分析一篇写作作答。
 * @param text 作答全文
 * @param taskIndex 1 或 2，决定段落与结构阈值
 * @param minWords 该题的最低字数（来自套题配置，缺省按 150 / 250）
 */
export function analyzeWriting(text: string, taskIndex: 1 | 2, minWords?: number): WritingCheckReport {
  const profile = TASK_PROFILES[taskIndex]
  const paragraphs = splitParagraphs(text)
  const sentences = paragraphs.flatMap((paragraph) => splitSentences(paragraph))
  const words = countWords(text)
  const connectiveCount = countConnectives(text.toLowerCase())
  const stats = sentenceStats(sentences)
  const firstParagraph = paragraphs[0] ?? ''
  const report: Omit<WritingCheckReport, 'items'> = {
    words,
    paragraphs: paragraphs.length,
    sentences: sentences.length,
    avgSentenceWords: stats.avg,
    longSentenceRatio: stats.longRatio,
    connectiveCount,
    connectiveDensity: words > 0 ? Math.round((connectiveCount / words) * 100 * 10) / 10 : 0,
    repeatedWords: findRepeatedWords(text),
    hasOverview: OVERVIEW_PATTERN.test(text),
    hasPosition: POSITION_PATTERN.test(firstParagraph),
  }
  const floor = minWords ?? (taskIndex === 1 ? 150 : 250)
  return { ...report, items: buildItems(report, floor, profile) }
}
