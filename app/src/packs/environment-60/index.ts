// 词包入口（PRD 5.3）：静态 JSON 构建期打包、运行时直接 import 并在内存建索引，
// 不写 IndexedDB；词条量级（数千词）的内存查询无性能问题。
// 词库分批扩展（第七阶段起）：基础词群在 pack.json，扩展词群按 g07+ 分文件存放，
// 每文件含一个词群与其全部词条，便于分批生成、审核与补丁。
// 外部数据在边界处校验（general-agents 5.8），校验通过后才构造可信的只读领域数据。
import raw from './pack.json'
import rawExperiment from './experiment.json'
import rawG07 from './groups/g07.json'
import rawG08 from './groups/g08.json'
import rawG09 from './groups/g09.json'
import type { Entry, PackGroup, WordPack } from '@/models/word-pack'

const VALID_SOURCES = ['curated', 'dictionary', 'ai', 'user'] as const
const VALID_QUALITY_STATUSES = ['unreviewed', 'accepted', 'rejected'] as const

interface GroupFile {
  group: PackGroup
  entries: Entry[]
}

const groupFiles: GroupFile[] = [rawG07, rawG08, rawG09] as unknown as GroupFile[]

const pack = validatePack(mergePackData(raw, groupFiles))

/** 合并基础词包与扩展词群文件；词群 id 重复视为内容错误，直接抛错。
 *  返回 unknown，交由 validatePack 统一做最终边界校验（单一边界原则）。 */
function mergePackData(base: unknown, files: GroupFile[]): unknown {
  const source = base as WordPack
  const groups = [...source.groups]
  const entries = [...source.entries]
  for (const file of files) {
    if (groups.some((group) => group.id === file.group.id)) throw new Error(`词群 id 重复：${file.group.id}`)
    groups.push(file.group)
    entries.push(...file.entries)
  }
  return { ...source, groups, entries }
}

/** 校验词包结构、必填字段与引用完整性；校验失败抛错并指出问题词条。 */
export function validatePack(data: unknown): WordPack {
  if (typeof data !== 'object' || data === null) throw new Error('词包根节点必须是对象')
  const candidate = data as Partial<WordPack>

  assertNonEmptyString(candidate.packId, '词包 packId')
  if (typeof candidate.version !== 'number' || candidate.version < 1) {
    throw new Error('词包 version 必须是 ≥1 的整数')
  }
  assertNonEmptyString(candidate.title, '词包 title')
  if (!Array.isArray(candidate.groups) || candidate.groups.length === 0) {
    throw new Error('词包 groups 不能为空')
  }
  if (!Array.isArray(candidate.entries) || candidate.entries.length === 0) {
    throw new Error('词包 entries 不能为空')
  }

  const groupIds = new Set(candidate.groups.map((group) => String(group.id)))
  const entryIds = new Set<string>()
  for (const entry of candidate.entries) {
    const value = entry as Partial<Entry>
    assertNonEmptyString(value.id, '词条 id')
    if (entryIds.has(value.id)) throw new Error(`词条 id 重复：${value.id}`)
    entryIds.add(value.id)
    if (value.packId !== candidate.packId) throw new Error(`词条 ${value.id} 的 packId 与词包不一致`)
    assertNonEmptyString(value.lemma, `词条 ${value.id} 的 lemma`)
    assertNonEmptyString(value.pos, `词条 ${value.id} 的 pos`)
    assertNonEmptyString(value.meaningZh, `词条 ${value.id} 的 meaningZh`)
    assertNonEmptyString(value.groupId, `词条 ${value.id} 的 groupId`)
    if (!groupIds.has(value.groupId)) throw new Error(`词条 ${value.id} 引用了不存在的词群 ${value.groupId}`)
    if (!Array.isArray(value.variants)) throw new Error(`词条 ${value.id} 的 variants 必须是数组`)
    if (!VALID_SOURCES.includes(value.source as Entry['source'])) {
      throw new Error(`词条 ${value.id} 的 source 非法：${value.source}`)
    }
    if (!VALID_QUALITY_STATUSES.includes(value.qualityStatus as Entry['qualityStatus'])) {
      throw new Error(`词条 ${value.id} 的 qualityStatus 非法：${value.qualityStatus}`)
    }
  }

  return candidate as WordPack
}

function assertNonEmptyString(value: unknown, label: string): asserts value is string {
  if (typeof value !== 'string' || value.trim() === '') throw new Error(`${label} 缺失或为空`)
}

const entryIndex = new Map<string, Entry>(pack.entries.map((entry) => [entry.id, entry]))
const groupIndex = new Map<string, PackGroup>(pack.groups.map((group) => [group.id, group]))

/**
 * A/B 图像对照实验分组（PRD 1.3）：A 组有图、B 组暂不展示，7 日后向 B 组开放。
 * 实验仅覆盖首批 60 词；后续扩展词条不参与对照，getExperimentGroup 按 B 组返回。
 */
export type ExperimentGroup = 'A' | 'B'

const experiment = validateExperiment(rawExperiment, pack)

function validateExperiment(data: unknown, target: WordPack): { groupA: string[]; groupB: string[] } {
  if (typeof data !== 'object' || data === null) throw new Error('实验分组必须是对象')
  const candidate = data as { groupA?: unknown; groupB?: unknown }
  if (!Array.isArray(candidate.groupA) || !Array.isArray(candidate.groupB)) {
    throw new Error('实验分组的 groupA/groupB 必须是数组')
  }
  const groupA = candidate.groupA as string[]
  const groupB = candidate.groupB as string[]
  const allIds = new Set(target.entries.map((entry) => entry.id))
  const seen = new Set<string>()
  for (const id of [...groupA, ...groupB]) {
    if (!allIds.has(id)) throw new Error(`实验分组引用了不存在的词条：${id}`)
    if (seen.has(id)) throw new Error(`词条被重复分组：${id}`)
    seen.add(id)
  }
  return { groupA, groupB }
}

export function getExperimentGroup(entryId: string): ExperimentGroup {
  return experiment.groupA.includes(entryId) ? 'A' : 'B'
}

/** 实验对照范围内（实验分组文件实际覆盖）的词条 ID，供实验分析统计使用。 */
export function getExperimentEntryIds(): { groupA: string[]; groupB: string[] } {
  return { groupA: experiment.groupA, groupB: experiment.groupB }
}

/** 当前词包（校验通过后的只读数据）。 */
export function getPack(): WordPack {
  return pack
}

export function getEntry(entryId: string): Entry | undefined {
  return entryIndex.get(entryId)
}

export function getGroup(groupId: string): PackGroup | undefined {
  return groupIndex.get(groupId)
}

export function getEntriesByGroup(groupId: string): Entry[] {
  return pack.entries.filter((entry) => entry.groupId === groupId)
}

/** 词条在词包中的顺序下标，用于新词按词包顺序入队；不存在返回 -1。 */
export function getEntryOrderIndex(entryId: string): number {
  return pack.entries.findIndex((entry) => entry.id === entryId)
}
