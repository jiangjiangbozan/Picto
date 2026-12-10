// 同义替换练习服务：练习记录（只追加）、累计统计与用户自制替换组的管理。
// 自制组存 Dexie（用户自制即用户权威，不走审核闭环），出题时与静态 120 组合并；
// prompt 命中词条时自动关联 entryId（entryCatalog 词包 ∪ 词书统一口径）。
import { database } from '@/db/database'
import {
  addSynonymToIndex,
  buildSynonymIndex,
  findSynonymDuplicateInIndex,
} from '@/core/synonym'
import { matchEntryByLemma } from '@/core/notebook'
import { allEntries } from '@/services/entryCatalog'
import type { SynonymCustomGroup, SynonymGroup, SynonymLog } from '@/models/synonym'

export interface SynonymStats {
  total: number
  correct: number
  /** 总正确率 0–100；无记录为 null。 */
  accuracy: number | null
}

/** 批量导入结果：added 是实际落库的行，duplicateCount 是被跳过重复的输入行数。 */
export interface SynonymBatchResult {
  added: SynonymCustomGroup[]
  duplicateCount: number
}

/** 自制组 id 的下一个序号；从现有最大编号递增，避免删除中间项后复用旧 id。 */
function nextCustomNumber(rows: SynonymCustomGroup[]): number {
  return rows.reduce((max, row) => Math.max(max, Number(row.id.replace('cus-', '')) || 0), 0) + 1
}

/** 构造一条自制组：统一处理 entryId 关联与 id/createdAt/updatedAt，单条、批量与编辑共用。 */
function createCustomRow(
  group: Omit<SynonymCustomGroup, 'id' | 'createdAt' | 'updatedAt'>,
  number: number,
  now: number,
): SynonymCustomGroup {
  const matched = matchEntryByLemma(allEntries(), group.prompt)
  return {
    ...group,
    ...(matched ? { entryId: matched.id } : {}),
    id: `cus-${String(number).padStart(4, '0')}`,
    createdAt: now,
    updatedAt: now,
  }
}

/** 静态词包组与自制组共用的出题形状；只挑出题需要的字段，entryId 不进入出题管线。 */
function toSynonymGroup(custom: SynonymCustomGroup): SynonymGroup {
  const { id, prompt, answer, distractors, meaningZh, sentence } = custom
  return { id, prompt, answer, distractors, meaningZh, sentence }
}

export const synonymService = {
  /** 追加一条作答记录；同时写入题面/答案快照，删除自制组后历史仍可读。 */
  async logSubmission(
    group: Pick<SynonymGroup, 'id' | 'prompt' | 'answer' | 'meaningZh'>,
    chosen: string,
    correct: boolean,
    now: number,
  ): Promise<void> {
    const log: SynonymLog = {
      id: `${group.id}__${now}`,
      groupId: group.id,
      prompt: group.prompt,
      answer: group.answer,
      meaningZh: group.meaningZh,
      chosen,
      correct,
      createdAt: now,
    }
    await database.synonymLogs.add(log)
  },

  async getStats(): Promise<SynonymStats> {
    const [total, correct] = await Promise.all([
      database.synonymLogs.count(),
      database.synonymLogs.filter((log) => log.correct).count(),
    ])
    return { total, correct, accuracy: total === 0 ? null : Math.round((correct / total) * 100) }
  },

  /** 最近的作答记录（倒序），结果页回看用。 */
  async listRecent(limit: number): Promise<SynonymLog[]> {
    const rows = await database.synonymLogs.orderBy('createdAt').reverse().limit(limit).toArray()
    return rows as SynonymLog[]
  },

  /** 全部自制替换组（新建时间倒序）。 */
  async listCustom(): Promise<SynonymCustomGroup[]> {
    const rows = await database.synonymCustomGroups.orderBy('createdAt').reverse().toArray()
    return rows as SynonymCustomGroup[]
  },

  /** 新增一条自制替换组（id 自动编号 cus-0001 起，与静态组 syn-xxxx 区分）；
   *  prompt 命中词条目录时自动写入 entryId，供错题入本/加入复习计划直达词条。 */
  async addCustom(
    group: Omit<SynonymCustomGroup, 'id' | 'createdAt' | 'updatedAt'>,
    now: number,
  ): Promise<SynonymCustomGroup> {
    const existing = await database.synonymCustomGroups.toArray()
    const row = createCustomRow(group, nextCustomNumber(existing), now)
    await database.synonymCustomGroups.add(row)
    return row
  },

  /**
   * 编辑自制组：主键与 createdAt 不变，重新按 prompt 关联词条，写入 updatedAt。
   * 不存在时直接报错——编辑入口只能从现有列表进入，静默新增会掩盖状态错误。
   */
  async updateCustom(
    id: string,
    group: Omit<SynonymCustomGroup, 'id' | 'createdAt' | 'updatedAt'>,
    now: number,
  ): Promise<SynonymCustomGroup> {
    const existing = await database.synonymCustomGroups.get(id)
    if (!existing) throw new Error(`自制替换组不存在：${id}`)
    const matched = matchEntryByLemma(allEntries(), group.prompt)
    const row: SynonymCustomGroup = {
      ...existing,
      ...group,
      id: existing.id,
      createdAt: existing.createdAt,
      updatedAt: now,
    }
    if (matched) row.entryId = matched.id
    else delete row.entryId
    await database.synonymCustomGroups.put(row)
    return row
  },

  /**
   * 批量新增自制组：一次性读取现有最大 id，在一个 Dexie 事务内查重并 bulkAdd。
   * knownGroups 用于把静态组/调用方当前列表一起纳入查重；重复行跳过而不是让整批失败，
   * keepDuplicates=true 时保留重复（用于用户明确要保留同一 prompt 的不同替换）。
   * 查重用增量索引，避免每行重新扫描已有组。
   */
  async addCustomBatch(
    groups: Array<Omit<SynonymCustomGroup, 'id' | 'createdAt' | 'updatedAt'>>,
    now: number,
    knownGroups: SynonymGroup[] = [],
    keepDuplicates = false,
  ): Promise<SynonymBatchResult> {
    if (groups.length === 0) return { added: [], duplicateCount: 0 }
    return database.transaction('rw', database.synonymCustomGroups, async () => {
      const existing = await database.synonymCustomGroups.toArray()
      const index = buildSynonymIndex([...knownGroups, ...existing.map(toSynonymGroup)])
      let number = nextCustomNumber(existing)
      const added: SynonymCustomGroup[] = []
      let duplicateCount = 0
      for (const group of groups) {
        if (!keepDuplicates && findSynonymDuplicateInIndex(group, index)) {
          duplicateCount += 1
          continue
        }
        const row = createCustomRow(group, number, now)
        number += 1
        added.push(row)
        addSynonymToIndex(index, toSynonymGroup(row))
      }
      if (added.length > 0) await database.synonymCustomGroups.bulkAdd(added)
      return { added, duplicateCount }
    })
  },

  /** 按 id 查找自制替换组（cus-xxxx）；静态组（syn-xxxx）由调用方先经 findSynonymGroup 查。错题入本用。 */
  async findGroupById(id: string): Promise<SynonymGroup | undefined> {
    const custom = await database.synonymCustomGroups.get(id)
    if (custom) return toSynonymGroup(custom)
    return undefined
  },

  async removeCustom(id: string): Promise<void> {
    await database.synonymCustomGroups.delete(id)
  },

  /** 静态词包组转自制组的通用形状（出题管线统一消费 SynonymGroup）。 */
  toSynonymGroup(custom: SynonymCustomGroup): SynonymGroup {
    return toSynonymGroup(custom)
  },
}
