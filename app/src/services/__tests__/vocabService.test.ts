// 词书服务测试：导入落库（幂等）、列表注册、删除、批量加入学习计划。
// 全部使用自造 fixture 数据，不含任何真实词书内容。
import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { database } from '@/db/database'
import { findEntry, isCatalogReady, reloadEntryCatalog } from '@/services/entryCatalog'
import { studyPlanService } from '@/services/studyPlanService'
import { vocabService } from '@/services/vocabService'
import type { ParsedVocabEntry } from '@/models/vocab-book'

const BOOK_A = 'test-book-a'
const BOOK_B = 'test-book-b'

function sampleEntries(n: number): ParsedVocabEntry[] {
  return Array.from({ length: n }, (_, i) => ({
    lemma: `testword${i + 1}`,
    pos: 'n.',
    meaningZh: `测试释义${i + 1}`,
  }))
}

beforeEach(async () => {
  await database.settings.delete('activeStudyBookId')
  await database.vocabBooks.clear()
  await database.vocabEntries.clear()
  await database.cards.clear()
  await reloadEntryCatalog()
})

afterEach(async () => {
  await database.vocabBooks.clear()
  await database.vocabEntries.clear()
  await database.cards.clear()
  await reloadEntryCatalog()
})

describe('vocabService.importBook', () => {
  it('导入词条落库并可在目录中查到', async () => {
    const book = await vocabService.importBook(BOOK_A, '测试词书A', sampleEntries(5), 'excel')
    expect(book.wordCount).toBe(5)
    const rows = await vocabService.listEntries(BOOK_A)
    expect(rows).toHaveLength(5)
    expect(rows[0]).toMatchObject({ lemma: 'testword1', order: 1, bookId: BOOK_A })
    expect(rows[0]!.id).toMatch(/^vbtestbook/)

    await reloadEntryCatalog()
    expect(isCatalogReady()).toBe(true)
    const found = findEntry(rows[0]!.id)
    expect(found?.lemma).toBe('testword1')
    expect(found?.packId).toBe(BOOK_A)
    expect(found?.source).toBe('user')
  })

  it('同 bookId 重复导入覆盖旧词条（幂等）', async () => {
    await vocabService.importBook(BOOK_A, '测试词书A', sampleEntries(3), 'excel')
    await vocabService.importBook(BOOK_A, '测试词书A v2', sampleEntries(4), 'excel')
    const rows = await vocabService.listEntries(BOOK_A)
    expect(rows).toHaveLength(4)
    const books = (await database.vocabBooks.toArray()).filter((b) => b.bookId === BOOK_A)
    expect(books).toHaveLength(1)
    expect(books[0]!.title).toBe('测试词书A v2')
  })

  it('禁止覆盖内置真经词书', async () => {
    await expect(
      vocabService.importBook('ielts-zhenjing', 'x', sampleEntries(1), 'excel'),
    ).rejects.toThrow('内置词书')
  })

  it('分批写入触发进度回调', async () => {
    const events: Array<[number, number]> = []
    await vocabService.importBook(BOOK_A, '进度', sampleEntries(5), 'excel', (imported, total) =>
      events.push([imported, total]),
    )
    expect(events.length).toBeGreaterThanOrEqual(1)
    expect(events[events.length - 1]).toEqual([5, 5])
  })
})

describe('vocabService.listBooks', () => {
  it('首次调用自动注册内置真经词书', async () => {
    const books = await vocabService.listBooks()
    const zhenjing = books.find((book) => book.bookId === 'ielts-zhenjing')
    expect(zhenjing).toBeDefined()
    expect(zhenjing?.source).toBe('registered')
    expect(zhenjing?.wordCount).toBeGreaterThan(0)
  })

  it('列表按导入时间升序，注册只补一次', async () => {
    await vocabService.listBooks()
    await vocabService.importBook(BOOK_A, 'A', sampleEntries(1), 'pdf')
    const books = await vocabService.listBooks()
    expect(books.filter((book) => book.bookId === 'ielts-zhenjing')).toHaveLength(1)
    const ids = books.map((book) => book.bookId)
    expect(ids.indexOf('ielts-zhenjing')).toBeLessThan(ids.indexOf(BOOK_A))
  })
})

describe('vocabService.removeBook', () => {
  it('删除词条与元数据，目录同步失效', async () => {
    await vocabService.importBook(BOOK_A, 'A', sampleEntries(2), 'excel')
    const rows = await vocabService.listEntries(BOOK_A)
    await vocabService.removeBook(BOOK_A)
    expect(await vocabService.listEntries(BOOK_A)).toHaveLength(0)
    await reloadEntryCatalog()
    expect(findEntry(rows[0]!.id)).toBeUndefined()
  })

  it('内置词书不可删除', async () => {
    await expect(vocabService.removeBook('ielts-zhenjing')).rejects.toThrow('不可删除')
  })
})

describe('vocabService.addEntriesToStudyPlan', () => {
  it('批量建 new 卡片且幂等', async () => {
    await vocabService.importBook(BOOK_A, 'A', sampleEntries(4), 'excel')
    const rows = await vocabService.listEntries(BOOK_A)
    const ids = rows.map((row) => row.id)

    const first = await vocabService.addEntriesToStudyPlan(BOOK_A, ids)
    expect(first.added).toBe(4)
    expect(first.skipped).toBe(0)

    const second = await vocabService.addEntriesToStudyPlan(BOOK_A, ids.slice(0, 2))
    expect(second.added).toBe(0)
    expect(second.skipped).toBe(2)

    const cards = await database.cards.toArray()
    expect(cards).toHaveLength(4)
    expect(cards.every((card) => card.state === 'new')).toBe(true)
    expect(cards.every((card) => card.bookId === BOOK_A)).toBe(true)
  })

  it('两本文各自保留卡片，切换只改当前学习词书，且拒绝混入两本书', async () => {
    await vocabService.importBook(BOOK_A, '测试词书A', sampleEntries(3), 'excel')
    await vocabService.importBook(BOOK_B, '测试词书B', sampleEntries(3), 'excel')
    const rowsA = await vocabService.listEntries(BOOK_A)
    const rowsB = await vocabService.listEntries(BOOK_B)
    const idsA = rowsA.map((row) => row.id)
    const idsB = rowsB.map((row) => row.id)

    await studyPlanService.addEntriesToPlan(BOOK_A, idsA)
    await studyPlanService.addEntriesToPlan(BOOK_B, idsB)
    expect(await studyPlanService.getActiveBookId()).toBe(BOOK_B)

    const cards = await database.cards.toArray()
    expect(cards.filter((card) => card.bookId === BOOK_A)).toHaveLength(3)
    expect(cards.filter((card) => card.bookId === BOOK_B)).toHaveLength(3)

    await studyPlanService.setActiveBook(BOOK_A)
    expect(await studyPlanService.getActiveBookId()).toBe(BOOK_A)
    // 切回 A 后 B 的卡片仍在，学习进度没有被删除或重置。
    expect(await database.cards.where('bookId').equals(BOOK_B).count()).toBe(3)

    await expect(studyPlanService.addEntriesToPlan(BOOK_A, [...idsA, ...idsB])).rejects.toThrow('不能混入')
  })

  it('只有元数据、没有词条的空词书不会把学习计划卡成空白', async () => {
    await database.vocabBooks.put({
      bookId: 'empty-book',
      title: '只有元数据的空书',
      description: '',
      wordCount: 5,
      source: 'excel',
      importedAt: 1,
    })
    await reloadEntryCatalog()

    expect(await studyPlanService.getActiveBookId()).toBe('ielts-zhenjing')
    await expect(studyPlanService.setActiveBook('empty-book')).rejects.toThrow('还没有可学的词条')
    await expect(studyPlanService.addEntriesToPlan('empty-book', [])).rejects.toThrow('还没有可学的词条')
  })
})
