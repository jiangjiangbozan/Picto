// 词书管理：导入落库、内置词书注册、列表、删除、整本加入学习计划。
// 词条行 id 前缀 vb<bookId 短码>-<序号>；entryCatalog 在导入/删除后全量重建。
import { database } from '@/db/database'
import type { VocabBook, VocabBookEntry } from '@/models/vocab-book'
import { KNOWN_BOOK_IDS, type ParsedVocabEntry } from '@/models/vocab-book'
import { reloadEntryCatalog } from '@/services/entryCatalog'
import { studyPlanService } from '@/services/studyPlanService'

/** 现有静态词包「雅思词汇真经」的注册条目：词条不入库（走内存词包），仅登记元信息供词书中心展示。 */
const ZHENJING_REGISTERED: VocabBook = {
  bookId: KNOWN_BOOK_IDS.zhenjing,
  title: '雅思词汇真经',
  description: '内置词书：22 个主题章节、双语例句与场景图配图（词条不占词书库）',
  wordCount: 0, // 落库时按词包实际词条数写入
  source: 'registered',
  importedAt: 0,
}

/** 书 ID → 词条 id 前缀短码。 */
function shortCodeOf(bookId: string): string {
  const known: Record<string, string> = {
    [KNOWN_BOOK_IDS.zhenjing]: 'zj',
    [KNOWN_BOOK_IDS.core8000]: '8000',
    [KNOWN_BOOK_IDS.full9400]: '9400',
  }
  if (known[bookId]) return known[bookId]
  const cleaned = bookId.replace(/[^a-zA-Z0-9]/g, '')
  return cleaned.slice(0, 8) || 'book'
}

/** 两本自定义词书前缀相同（如 test-book-a / test-book-b）时，用短哈希避免词条 id 冲突。 */
function shortCodeHash(bookId: string): string {
  let hash = 2166136261
  for (let index = 0; index < bookId.length; index += 1) {
    hash ^= bookId.charCodeAt(index)
    hash = Math.imul(hash, 16777619)
  }
  return (hash >>> 0).toString(36).slice(0, 5)
}

export const vocabService = {
  /** 词书列表（含未导入时动态补上的内置真经注册条目），按导入时间升序。 */
  async listBooks(): Promise<VocabBook[]> {
    const stored = await database.vocabBooks.orderBy('importedAt').toArray()
    const hasZhenjing = stored.some((book) => book.bookId === ZHENJING_REGISTERED.bookId)
    const books = [...stored]
    if (!hasZhenjing) {
      // 未注册过时首次补写：把真经登记进库，词数取词包实际大小。
      const { getPack } = await import('@/packs/environment-60')
      const registered = { ...ZHENJING_REGISTERED, wordCount: getPack().entries.length }
      await database.vocabBooks.put(registered)
      books.unshift(registered)
    }
    return books.sort((left, right) => left.importedAt - right.importedAt)
  },

  /**
   * 导入词条并落库为一本词书（幂等：同 bookId 覆盖旧词条与元数据）。
   * 分批事务写入（每批 2000 条），避免单事务过大导致长时间阻塞。
   */
  async importBook(
    bookId: string,
    title: string,
    entries: ParsedVocabEntry[],
    source: VocabBook['source'],
    onProgress?: (imported: number, total: number) => void,
  ): Promise<VocabBook> {
    if (bookId === ZHENJING_REGISTERED.bookId) {
      throw new Error('「雅思词汇真经」为内置词书，不能再导入覆盖')
    }
    const short = shortCodeOf(bookId)
    const otherBooks = (await database.vocabBooks.toArray()).filter((book) => book.bookId !== bookId)
    const usedShortCodes = new Set(otherBooks.map((book) => shortCodeOf(book.bookId)))
    // 保持已有书的首个短码不变；只给后来发生冲突的书加稳定的短哈希。
    const entryShortCode = usedShortCodes.has(short) ? `${short}-${shortCodeHash(bookId)}` : short
    const rows: VocabBookEntry[] = entries.map((entry, index) => ({
      id: `vb${entryShortCode}-${String(index + 1).padStart(6, '0')}`,
      bookId,
      order: index + 1,
      lemma: entry.lemma,
      variants: [],
      pos: entry.pos,
      meaningZh: entry.meaningZh,
      source: 'user',
      qualityStatus: 'accepted',
    }))

    const now = Date.now()
    const book: VocabBook = { bookId, title, wordCount: rows.length, source, importedAt: now }

    await database.transaction('rw', [database.vocabBooks, database.vocabEntries], async () => {
      // 幂等覆盖：先清掉同 bookId 的旧词条。
      await database.vocabEntries.where('bookId').equals(bookId).delete()
      await database.vocabBooks.put(book)
    })
    const BATCH = 2000
    for (let start = 0; start < rows.length; start += BATCH) {
      await database.vocabEntries.bulkPut(rows.slice(start, start + BATCH))
      onProgress?.(Math.min(start + BATCH, rows.length), rows.length)
    }
    await reloadEntryCatalog()
    return book
  },

  /** 删除词书：词条全删，引用该词书的卡片保留（由设置页孤立卡片流程处理）。 */
  async removeBook(bookId: string): Promise<void> {
    if (bookId === ZHENJING_REGISTERED.bookId) {
      throw new Error('内置词书不可删除')
    }
    await database.transaction('rw', [database.vocabBooks, database.vocabEntries], async () => {
      await database.vocabEntries.where('bookId').equals(bookId).delete()
      await database.vocabBooks.delete(bookId)
    })
    await reloadEntryCatalog()
  },

  /** 取单本词书全部词条（按 order 升序）。 */
  async listEntries(bookId: string): Promise<VocabBookEntry[]> {
    return database.vocabEntries.where('bookId').equals(bookId).sortBy('order')
  },

  /** 词条分页（浏览大词书：按 order 升序，offset/limit）。 */
  async listEntriesPage(
    bookId: string,
    offset: number,
    limit: number,
  ): Promise<{ items: VocabBookEntry[]; hasMore: boolean }> {
    const collection = database.vocabEntries.where('bookId').equals(bookId)
    const items = await collection.offset(offset).limit(limit + 1).sortBy('order')
    const hasMore = items.length > limit
    return { items: hasMore ? items.slice(0, limit) : items, hasMore }
  },

  /**
   * 批量加入学习计划：只接受同一本词书的词条，并把当前学习词书切到该本。
   * 已有卡片的词条跳过，幂等；切换后另一本文的卡片与进度仍留在库中。
   */
  async addEntriesToStudyPlan(bookId: string, entryIds: string[]): Promise<{ added: number; skipped: number }> {
    const result = await studyPlanService.addEntriesToPlan(bookId, entryIds)
    return { added: result.added, skipped: result.skipped }
  },

  /** bookId 是否为内置真经（导入 UI 禁止覆盖目标）。 */
  isBuiltinBook(bookId: string): boolean {
    return bookId === ZHENJING_REGISTERED.bookId
  },
}
