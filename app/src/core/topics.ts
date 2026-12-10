// 雅思话题映射（纯函数，P1 数据工程第一层）：把内置词书 22 个章节归纳到六大雅思话题域。
// 用途：词书页按话题筛选（写作/口语按话题取词比按章节更贴近输出场景）。
// 话题是「章节 → 话题」的静态归纳，不逐词标注；词条级 topic/frequency 字段（可选）留给
// 后续数据管线逐词精标（走 unreviewed 审核闭环），本映射不依赖词条字段。
export interface VocabTopic {
  id: string
  label: string
  /** 归入该话题的内置词书章节 id（g01–g22）。 */
  groupIds: string[]
}

export const VOCAB_TOPICS: VocabTopic[] = [
  { id: 'nature', label: '自然与环境', groupIds: ['g01', 'g02', 'g03', 'g04'] },
  { id: 'education', label: '教育与语言', groupIds: ['g05', 'g08'] },
  { id: 'technology', label: '科技与创造', groupIds: ['g06', 'g10'] },
  { id: 'society', label: '社会与人文', groupIds: ['g07', 'g15', 'g16', 'g17', 'g18', 'g19'] },
  { id: 'lifestyle', label: '生活与健康', groupIds: ['g09', 'g11', 'g12', 'g13', 'g14', 'g21'] },
  { id: 'abstract', label: '抽象与描述', groupIds: ['g20', 'g22'] },
]

/** 章节 → 话题 id 的反向索引；未知章节返回 undefined。 */
const GROUP_TO_TOPIC = new Map<string, string>(
  VOCAB_TOPICS.flatMap((topic) => topic.groupIds.map((groupId) => [groupId, topic.id] as const)),
)

export function topicIdOfGroup(groupId: string): string | undefined {
  return GROUP_TO_TOPIC.get(groupId)
}

export function topicLabelOf(topicId: string | undefined): string | undefined {
  return VOCAB_TOPICS.find((topic) => topic.id === topicId)?.label
}

/** 词条所属话题：优先词条自带 topic 字段（数据管线精标），否则按章节归纳。 */
export function topicOfEntry(entry: { topic?: string; groupId: string }): string | undefined {
  return entry.topic ?? topicIdOfGroup(entry.groupId)
}
