// 学习计划归属（单一当前词书）：计划不按“所有卡片的大杂烩”工作，而是按 bookId 隔离。
// 切换词书只改 activeStudyBookId，旧书的卡片、到期时间、会话都留在原位；
// 任何入口（整本加入、单词详情、生词本）新增计划词时都显式落到该词所属词书，避免再次混学。
import { createNewCard } from '@/core/srs'
import { database } from '@/db/database'
import type { Card } from '@/models/learning'
import { KNOWN_BOOK_IDS } from '@/models/vocab-book'
import type { Entry } from '@/models/word-pack'
import { allEntries, findEntry } from '@/services/entryCatalog'
import { settingsService } from '@/services/settingsService'

export interface ActiveBookSummary {
  bookId: string
  title: string
  wordCount: number
  /** 内置书没有用户导入记录时也能给界面一个稳定来源标识。 */
  source: 'builtin' | 'imported'
}

export interface AddToPlanResult {
  added: number
  skipped: number
  /** 为了让新增词进入当前计划而发生的词书切换；界面据此提示“旧书进度已保留”。 */
  activeBookId: string
}

const BUILTIN_BOOK_ID = KNOWN_BOOK_IDS.zhenjing
const BUILTIN_TITLE = '雅思词汇真经'

/** 词条所属的学习词书：内置词包不是包 ID（environment-60），而是词书中心登记的 ielts-zhenjing。 */
export function bookIdOfEntry(entry: Entry): string {
  return entry.source === 'user' ? entry.packId : BUILTIN_BOOK_ID
}

export function isEntryInBook(entry: Entry, bookId: string): boolean {
  return bookIdOfEntry(entry) === bookId
}

/** 当前词书的全部本地词条（不含其他词书）；静态词包与导入词书统一走词条目录。 */
export function entriesOfBook(bookId: string): Entry[] {
  return allEntries().filter((entry) => isEntryInBook(entry, bookId))
}

async function bookExists(bookId: string): Promise<boolean> {
  if (bookId === BUILTIN_BOOK_ID) return true
  return (await database.vocabBooks.get(bookId)) !== undefined
}

/** 只有元数据、没有词条的空词书不能作为当前学习计划，否则首页/学习页会一直空白。 */
async function bookHasEntries(bookId: string): Promise<boolean> {
  if (bookId === BUILTIN_BOOK_ID) return true
  return (await database.vocabEntries.where('bookId').equals(bookId).count()) > 0
}

/**
 * 解析当前学习词书：
 * 1. 优先使用用户显式设置的词书（且它确实有可学词条）；
 * 2. 老用户没有设置时，取最近更新卡片所属词书（保留他正在学的那本）；
 * 3. 都没有时取第一本有词条的导入词书，最后回到内置真经。
 * 解析结果写回设置，首页/词书页/学习页因此共享同一个权威值。
 */
export async function resolveActiveBookId(): Promise<string> {
  const saved = await settingsService.getActiveStudyBookId()
  if (saved && (await bookExists(saved)) && (await bookHasEntries(saved))) return saved

  const latestCard = await database.cards.orderBy('updatedAt').reverse().first()
  if (
    latestCard?.bookId &&
    (await bookExists(latestCard.bookId)) &&
    (await bookHasEntries(latestCard.bookId))
  ) {
    await settingsService.setActiveStudyBookId(latestCard.bookId)
    return latestCard.bookId
  }

  const books = await database.vocabBooks.orderBy('importedAt').toArray()
  for (const book of books) {
    if (!(await bookHasEntries(book.bookId))) continue
    await settingsService.setActiveStudyBookId(book.bookId)
    return book.bookId
  }

  await settingsService.setActiveStudyBookId(BUILTIN_BOOK_ID)
  return BUILTIN_BOOK_ID
}

export const studyPlanService = {
  resolveActiveBookId,

  async getActiveBookId(): Promise<string> {
    return resolveActiveBookId()
  },

  /** 切换当前词书；只切计划上下文，不删改另一本文的任何卡片或会话。 */
  async setActiveBook(bookId: string): Promise<void> {
    if (!(await bookExists(bookId))) throw new Error(`词书不存在：${bookId}`)
    if (!(await bookHasEntries(bookId))) {
      throw new Error('这本词书还没有可学的词条，请先重新导入词书')
    }
    await settingsService.setActiveStudyBookId(bookId)
  },

  /** 当前词书展示信息；内置书即使尚未登记也能返回词包实际词数。 */
  async getActiveBookSummary(): Promise<ActiveBookSummary> {
    const bookId = await resolveActiveBookId()
    const row = await database.vocabBooks.get(bookId)
    if (row) {
      return {
        bookId: row.bookId,
        title: row.title,
        wordCount: bookId === BUILTIN_BOOK_ID ? entriesOfBook(bookId).length : row.wordCount,
        source: row.source === 'registered' ? 'builtin' : 'imported',
      }
    }
    return { bookId, title: BUILTIN_TITLE, wordCount: entriesOfBook(bookId).length, source: 'builtin' }
  },

  bookIdOfEntry,
  entriesOfBook,

  /**
   * 把词条加入学习计划。
   * - 只接受同一本书的词条，避免一个入口又把多本书塞进同一计划；
   * - 已有卡片的词条幂等跳过，不覆盖其到期/易度；
   * - 加入后把当前学习词书切到这本书，切换前另一本文的进度原样保留。
   */
  async addEntriesToPlan(bookId: string, entryIds: string[]): Promise<AddToPlanResult> {
    if (!(await bookExists(bookId))) throw new Error(`词书不存在：${bookId}`)
    if (!(await bookHasEntries(bookId))) {
      throw new Error('这本词书还没有可学的词条，请先重新导入词书')
    }
    const entries = entryIds.map((entryId) => findEntry(entryId))
    for (let index = 0; index < entries.length; index += 1) {
      const entry = entries[index]
      if (!entry) throw new Error(`词条不存在：${entryIds[index]}`)
      if (!isEntryInBook(entry, bookId)) {
        throw new Error(`词条 ${entry.lemma} 不属于词书 ${bookId}，不能混入同一学习计划`)
      }
    }

    const existing = await database.cards.bulkGet(entryIds)
    const now = Date.now()
    const missing = entryIds.filter((entryId, index) => existing[index] === undefined)
    if (missing.length > 0) {
      const batchSize = 500
      for (let start = 0; start < missing.length; start += batchSize) {
        await database.cards.bulkPut(
          missing.slice(start, start + batchSize).map((entryId) => createNewCard(entryId, now, bookId)),
        )
      }
    }
    await settingsService.setActiveStudyBookId(bookId)
    return { added: missing.length, skipped: entryIds.length - missing.length, activeBookId: bookId }
  },

  /**
   * 修复历史卡片/备份导入后缺失或错误的 bookId。
   * 只改归属，不动 SRS 进度；词条已失效的卡片留给孤立卡片流程处理。
   */
  async reconcileCardBookIds(): Promise<number> {
    const cards = await database.cards.toArray()
    const changed = cards
      .map((card) => {
        const entry = findEntry(card.entryId)
        if (!entry) return null
        const bookId = bookIdOfEntry(entry)
        return card.bookId === bookId ? null : { ...card, bookId }
      })
      .filter((card): card is Card => card !== null)
    if (changed.length > 0) await database.cards.bulkPut(changed)
    return changed.length
  },
}
