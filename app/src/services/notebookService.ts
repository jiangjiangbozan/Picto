// 生词本服务（PRD 0.x P1 生词本）：手动添加（来源与上下文）、自动/手动关联词条、
// 删除与“加入复习计划”（为关联词条建立 new 卡片，纳入后续新词池）。
// 匹配规则见 core/notebook.ts：精确匹配 lemma+variants，不做词形还原。
import { database } from '@/db/database'
import type { NotebookEntry, NotebookSource } from '@/models/learning'
import type { Entry } from '@/models/word-pack'
import { matchEntryByLemma, normalizeLemmaText } from '@/core/notebook'
import { allEntries, findEntry } from '@/services/entryCatalog'
import { bookIdOfEntry, studyPlanService } from '@/services/studyPlanService'

export type { NotebookSource }

export interface AddNotebookInput {
  originalText: string
  context?: string
  source: NotebookSource
}

export const notebookService = {
  /**
   * 添加条目：标准化原文精确匹配词包，命中自动关联 entryId；
   * 幂等：同一原文（或同一关联词条）已存在时返回既有条目，不重复添加。
   */
  async add(input: AddNotebookInput): Promise<NotebookEntry> {
    const originalText = input.originalText.trim()
    if (!originalText) throw new Error('内容不能为空')
    const matched = matchEntryByLemma(allEntries(), originalText)
    const entryId = matched?.id

    const existing = await findDuplicate(originalText, entryId)
    if (existing) return existing

    const entry: NotebookEntry = {
      id: crypto.randomUUID(),
      originalText,
      entryId,
      context: input.context?.trim() || undefined,
      source: input.source,
      createdAt: Date.now(),
    }
    await database.notebook.add(entry)
    return entry
  },

  /** 词条入本（学习卡片 / 听写错词）：原文取词条词形，自动关联。 */
  async addFromEntry(entry: Entry, source: NotebookSource, context?: string): Promise<NotebookEntry> {
    return this.add({ originalText: entry.lemma, context: context ?? entry.example, source })
  },

  /** 全部条目，按添加时间倒序。 */
  async list(): Promise<NotebookEntry[]> {
    return database.notebook.orderBy('createdAt').reverse().toArray()
  },

  /** 该词条是否已有生词本条目（用于卡片/听写页“已加入”状态）。 */
  async hasEntry(entryId: string): Promise<boolean> {
    const items = await database.notebook.where('entryId').equals(entryId).limit(1).toArray()
    return items.length > 0
  },

  async remove(id: string): Promise<void> {
    await database.notebook.delete(id)
  },

  /** 手动关联：按输入文本精确匹配词条目录，命中则写入 entryId；返回命中的词条。 */
  async associateByLemma(id: string, text: string): Promise<Entry | undefined> {
    const matched = matchEntryByLemma(allEntries(), text)
    if (matched) await database.notebook.update(id, { entryId: matched.id })
    return matched
  },

  /** 解除关联（保留原文本与上下文）。 */
  async unassociate(id: string): Promise<void> {
    await database.notebook.update(id, { entryId: undefined })
  },

  /** 关联词条是否已有卡片（已在复习计划中）。 */
  async isInStudyPlan(entryId: string): Promise<boolean> {
    return (await database.cards.get(entryId)) !== undefined
  },

  /** 加入复习计划：为词条建立 new 卡片（已有卡片时幂等，不覆盖学习状态）。 */
  async addToStudyPlan(entryId: string): Promise<void> {
    const entry = findEntry(entryId)
    if (!entry) throw new Error(`词条不存在：${entryId}`)
    const existing = await database.cards.get(entryId)
    if (existing) return
    await studyPlanService.addEntriesToPlan(bookIdOfEntry(entry), [entryId])
  },
}

/** 幂等键：有关联按 entryId，无关联按标准化原文。 */
async function findDuplicate(originalText: string, entryId: string | undefined): Promise<NotebookEntry | undefined> {
  if (entryId) {
    const byEntry = await database.notebook.where('entryId').equals(entryId).first()
    if (byEntry) return byEntry
  }
  const normalized = normalizeLemmaText(originalText)
  const all = await database.notebook.toArray()
  return all.find((entry) => entry.entryId === undefined && normalizeLemmaText(entry.originalText) === normalized)
}
