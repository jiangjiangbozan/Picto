// 词包入口（PRD 5.3）：构建期打包、运行时在内存建索引，不写 IndexedDB；词条量级（数千词）的内存查询无性能问题。
// 词库按主题章节分文件存放：pack.json 只保留词包元信息与 22 个分组声明，entries 置空，
// 每章一个 groups/gNN.json（含词群与其全部词条），便于分批替换、审核与补丁。
// 加载方式（D44）：22 章词条改为动态 import() 按需加载，每章是独立 chunk，不再进入口包
// （入口 index.js 由 2.2MB 降到约 0.6MB）。首次进入任意路由前由路由守卫统一 await ensurePack()，
// 之后 getPack() 等查询保持同步。外部数据在边界处校验（general-agents 5.8），全部校验通过后才一次性发布索引。
import raw from './pack.json'
import rawExperiment from './experiment.json'
import type { Entry, PackGroup, WordPack } from '@/models/word-pack'

const VALID_SOURCES = ['curated', 'dictionary', 'ai', 'user'] as const
const VALID_QUALITY_STATUSES = ['unreviewed', 'accepted', 'rejected'] as const

interface GroupFile {
  group: PackGroup
  entries: Entry[]
}

/** 词包尚未加载时调用同步查询的报错文案：提示调用方先 await ensurePack()。 */
const NOT_LOADED_MESSAGE = '词包尚未加载：请先 await ensurePack()（应用内由路由守卫统一完成）'

/** 章节加载器：按 pack.json 声明的分组顺序排列（顺序即章节顺序与新词入队顺序），缺文件视为构建错误。 */
function buildGroupLoaders(declaredGroups: PackGroup[]): Array<() => Promise<unknown>> {
  const modules = import.meta.glob<{ default: unknown }>('./groups/g*.json')
  return declaredGroups.map((group) => {
    const loader = modules[`./groups/${group.id}.json`]
    if (!loader) throw new Error(`词群文件缺失：groups/${group.id}.json`)
    return () => loader().then((module) => module.default)
  })
}

let pack: WordPack | null = null
let packPromise: Promise<WordPack> | null = null
let entryIndex = new Map<string, Entry>()
let groupIndex = new Map<string, PackGroup>()
/** 分组内词条按词包顺序预分组，避免列表页每次按 groupId 全量过滤（3.6k 词时为 O(n) 扫描）。 */
let groupEntriesIndex = new Map<string, Entry[]>()
/** 词条在词包中的顺序下标，供新词入队排序；原先每次 findIndex 也是 O(n)。 */
let entryOrderIndex = new Map<string, number>()

/** 加载并校验词包（幂等）：并发调用共享同一次加载；失败时清除进行中的 Promise，允许再次重试。 */
export function ensurePack(): Promise<WordPack> {
  if (pack) return Promise.resolve(pack)
  if (!packPromise) {
    packPromise = loadPack().catch((error: unknown) => {
      packPromise = null
      throw error
    })
  }
  return packPromise
}

async function loadPack(): Promise<WordPack> {
  const loaders = buildGroupLoaders((raw as { groups: PackGroup[] }).groups)
  const files = (await Promise.all(loaders.map((load) => load()))).map((data) => asGroupFile(data))
  const loaded = validatePack(mergePackData(raw, files))
  // 全部校验通过后才一次性发布索引：失败时不留下半初始化状态。
  pack = loaded
  entryIndex = new Map(loaded.entries.map((entry) => [entry.id, entry]))
  groupIndex = new Map(loaded.groups.map((group) => [group.id, group]))
  groupEntriesIndex = new Map<string, Entry[]>()
  entryOrderIndex = new Map<string, number>()
  loaded.entries.forEach((entry, index) => {
    entryOrderIndex.set(entry.id, index)
    const bucket = groupEntriesIndex.get(entry.groupId)
    if (bucket) bucket.push(entry)
    else groupEntriesIndex.set(entry.groupId, [entry])
  })
  experiment = validateExperiment(rawExperiment, loaded)
  return loaded
}

function asGroupFile(data: unknown): GroupFile {
  if (typeof data !== 'object' || data === null) throw new Error('词群文件根节点必须是对象')
  const file = data as Partial<GroupFile>
  if (typeof file.group !== 'object' || file.group === null || !Array.isArray(file.entries)) {
    throw new Error('词群文件必须包含 group 对象与 entries 数组')
  }
  return file as GroupFile
}

/** 合并基础词包与各章节词群文件。
 *  分组归属：pack.json 声明 22 个分组（决定展示与入队顺序），分组文件内的 group 是同一分组的元信息副本，
 *  合并时按 id 对齐并校验 title 一致，不重复追加分组；分组文件之间 id 重复视为内容错误。
 *  词条归属：分组文件内 entries 的 groupId 必须等于所属分组，否则视为拆分错误。
 *  返回 unknown，交由 validatePack 统一做最终边界校验（单一边界原则；
 *  pack.json 的 entries 为空，因此「entries 不能为空」只能在合并后判定）。 */
function mergePackData(base: unknown, files: GroupFile[]): unknown {
  const source = base as WordPack
  const groups = [...source.groups]
  const entries = [...source.entries]
  const fileGroupIds = new Set<string>()
  for (const file of files) {
    if (fileGroupIds.has(file.group.id)) throw new Error(`词群 id 重复：${file.group.id}`)
    fileGroupIds.add(file.group.id)
    const declared = groups.find((group) => group.id === file.group.id)
    if (!declared) throw new Error(`词群文件缺少对应分组声明：${file.group.id}`)
    if (declared.title !== file.group.title) {
      throw new Error(`词群 ${file.group.id} 的 title 与 pack.json 不一致：${file.group.title} ≠ ${declared.title}`)
    }
    for (const entry of file.entries) {
      if (entry.groupId !== file.group.id) {
        throw new Error(`词条 ${entry.id} 的 groupId 与所属词群不一致：${entry.groupId} ≠ ${file.group.id}`)
      }
    }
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

/** 词包必须已加载：未加载时直接抛错，不静默返回空数据。 */
function requirePack(): WordPack {
  if (!pack) throw new Error(NOT_LOADED_MESSAGE)
  return pack
}

/**
 * A/B 图像对照实验分组（PRD 1.3）：A 组有图、B 组暂不展示，7 日后向 B 组开放。
 * 词库整体替换为《雅思词汇真经》后，原首批 60 词实验样本失效，experiment.json 的 A/B 组置空，
 * 因此当前全部词条按 B 组返回；后续重新设计实验只需回填 experiment.json。
 */
export type ExperimentGroup = 'A' | 'B'

interface ExperimentConfig {
  groupA: string[]
  groupB: string[]
}

let experiment: ExperimentConfig = { groupA: [], groupB: [] }

function validateExperiment(data: unknown, target: WordPack): ExperimentConfig {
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
  requirePack()
  return experiment.groupA.includes(entryId) ? 'A' : 'B'
}

/** 实验对照范围内（实验分组文件实际覆盖）的词条 ID，供实验分析统计使用。 */
export function getExperimentEntryIds(): { groupA: string[]; groupB: string[] } {
  requirePack()
  return { groupA: experiment.groupA, groupB: experiment.groupB }
}

/** 当前词包（校验通过后的只读数据）。须在 ensurePack() 完成后调用。 */
export function getPack(): WordPack {
  return requirePack()
}

export function getEntry(entryId: string): Entry | undefined {
  requirePack()
  return entryIndex.get(entryId)
}

export function getGroup(groupId: string): PackGroup | undefined {
  requirePack()
  return groupIndex.get(groupId)
}

export function getEntriesByGroup(groupId: string): Entry[] {
  requirePack()
  return groupEntriesIndex.get(groupId) ?? []
}

/** 词条在词包中的顺序下标，用于新词按词包顺序入队；不存在返回 -1。 */
export function getEntryOrderIndex(entryId: string): number {
  requirePack()
  return entryOrderIndex.get(entryId) ?? -1
}
