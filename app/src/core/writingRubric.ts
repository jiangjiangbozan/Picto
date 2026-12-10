// 写作 rubric 结构化自评（纯函数，无 AI、不产出分数）：按官方评分的四个维度给出自撰中文
// 自评条目，帮助考生在作答时与交卷后按统一口径自查。产品红线：不做自动评分——这里的
// 每一条都是「做到了/没做到」的可自查事实，达成率只反映自评进度，不等于 band。
// 条目为原创撰写（参考公开评分维度的常见要点归纳），不照抄官方 descriptor 原文。
export type WritingDimension = 'task' | 'coherence' | 'lexical' | 'grammar'
export type WritingTaskKind = 'task1' | 'task2'

export interface WritingRubricItem {
  id: string
  dimension: WritingDimension
  text: string
}

export interface WritingDimensionSummary {
  dimension: WritingDimension
  label: string
  total: number
  checked: number
  /** 达成率 0–100；无条目时为 null。 */
  ratio: number | null
}

export interface WritingRubricSummary {
  byDimension: WritingDimensionSummary[]
  /** 全部条目的达成率 0–100；无条目时为 null。 */
  overallRatio: number | null
}

export const WRITING_DIMENSION_LABELS: Record<WritingDimension, string> = {
  task: '任务回应',
  coherence: '连贯衔接',
  lexical: '词汇资源',
  grammar: '语法多样与准确',
}

export const WRITING_RUBRICS: Record<WritingTaskKind, WritingRubricItem[]> = {
  task2: [
    { id: 't2-position', dimension: 'task', text: '开头段直接回应题目问题，立场清晰，不含糊摇摆' },
    { id: 't2-points', dimension: 'task', text: '每个主体段围绕一个分论点展开，且论点与题目直接相关' },
    { id: 't2-support', dimension: 'task', text: '分论点有具体展开（解释、举例、推一步的因果），不是只堆观点' },
    { id: 't2-coverage', dimension: 'task', text: '覆盖了题目要求的全部部分（讨论双方/利弊/原因+措施等）' },
    { id: 't2-paragraphs', dimension: 'coherence', text: '段落划分清晰（开头/主体/结尾），没有一段到底' },
    { id: 't2-linking', dimension: 'coherence', text: '使用了衔接手段，且连接词不重复堆砌同几个' },
    { id: 't2-flow', dimension: 'coherence', text: '段内句子顺序有逻辑，读者不需要自行猜测关系' },
    { id: 't2-precise', dimension: 'lexical', text: '有若干处精确用词或低位频词，不是全程通用词' },
    { id: 't2-paraphrase', dimension: 'lexical', text: '对题目关键词做了同义改写，不是反复照抄原题' },
    { id: 't2-spelling', dimension: 'lexical', text: '拼写与搭配没有反复出错（同一错误词重复出现视为未达成）' },
    { id: 't2-variety', dimension: 'grammar', text: '句式有变化：简单句与复杂句搭配，不全是同一结构' },
    { id: 't2-accuracy', dimension: 'grammar', text: '时态、主谓一致、单复数等基础错误极少且不影响理解' },
    { id: 't2-punctuation', dimension: 'grammar', text: '标点正确，没有逗号粘连的 run-on 长句' },
  ],
  task1: [
    { id: 't1-intro', dimension: 'task', text: '开头段改写了题干表述，不是照抄原句' },
    { id: 't1-overview', dimension: 'task', text: '有 overview：概括整体趋势或最显著特征，不堆砌细节' },
    { id: 't1-data', dimension: 'task', text: '描述有具体数据支撑（数字/比例/时段），不是只说上升下降' },
    { id: 't1-features', dimension: 'task', text: '覆盖了图表的主要特征，遗漏关键信息不超过一处' },
    { id: 't1-structure', dimension: 'coherence', text: '按逻辑组织信息（按趋势分组或按图分组），不是想到哪写到哪' },
    { id: 't1-order', dimension: 'coherence', text: '描述顺序与图表信息对应，读者能对照图理解' },
    { id: 't1-variety', dimension: 'lexical', text: '描述趋势/比例的表达多样，没有反复用同一句型' },
    { id: 't1-terms', dimension: 'lexical', text: '图表术语使用正确（proportion/percentage、number/amount 等分得清）' },
    { id: 't1-tense', dimension: 'grammar', text: '时态一致：过去数据用过去时、无时间信息用现在时' },
    { id: 't1-compare', dimension: 'grammar', text: '数字比较结构表达准确（倍数、最高/最低等）' },
    { id: 't1-sentences', dimension: 'grammar', text: '句子完整无 run-on，基础语法错误极少' },
  ],
}

/** 汇总自评勾选结果：按维度给出达成率，overall 为全部条目达成率。未知条目 ID 忽略。 */
export function summarizeRubric(kind: WritingTaskKind, checks: Record<string, boolean>): WritingRubricSummary {
  const items = WRITING_RUBRICS[kind]
  const dimensions = Object.keys(WRITING_DIMENSION_LABELS) as WritingDimension[]
  const byDimension = dimensions.map((dimension) => {
    const group = items.filter((item) => item.dimension === dimension)
    const checked = group.filter((item) => checks[item.id] === true).length
    return {
      dimension,
      label: WRITING_DIMENSION_LABELS[dimension],
      total: group.length,
      checked,
      ratio: group.length === 0 ? null : Math.round((checked / group.length) * 100),
    }
  })
  const overall = items.filter((item) => checks[item.id] === true).length
  return {
    byDimension,
    overallRatio: items.length === 0 ? null : Math.round((overall / items.length) * 100),
  }
}
