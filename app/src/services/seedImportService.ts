// 词书种子自动导入：应用启动时检查种子文件（public/assets/seeds/），
// 尚未导入的词书自动入库（幂等，settings 记录已导入版本），用户无需手动点导入。
// 种子文件由 scripts/export-vocab-seeds.mjs 从用户本地 Excel 生成（.gitignore，不入仓库）。
import { database } from '@/db/database'
import { reloadEntryCatalog } from '@/services/entryCatalog'
import { vocabService } from '@/services/vocabService'
import type { ParsedVocabEntry } from '@/models/vocab-book'

interface SeedPayload {
  bookId: string
  title: string
  entries: ParsedVocabEntry[]
}

/** 内置种子的版本号：种子内容升级时 +1 触发重导。 */
const SEEDS_VERSION = 1

export const seedImportService = {
  /** 启动导入：幂等；全部种子已是当前版本时零开销返回。 */
  async importSeedsIfNeeded(onStatus?: (message: string) => void): Promise<{ imported: string[]; skipped: string[] }> {
    const imported: string[] = []
    const skipped: string[] = []
    const markerRow = await database.settings.get('vocabSeedsImportedVersion')
    const markerVersion = typeof markerRow?.value === 'number' ? markerRow.value : 0
    if (markerVersion >= SEEDS_VERSION) return { imported, skipped }

    for (const bookId of ['ielts-8000', 'ielts-9400']) {
      // 既有手动导入的同名词书不覆盖（手动导入更新时间更新，尊重用户数据）。
      const existing = await database.vocabBooks.get(bookId)
      if (existing && existing.source !== 'registered') {
        skipped.push(bookId)
        continue
      }
      try {
        const response = await fetch(`/assets/seeds/vocab-${bookId}.json`)
        if (!response.ok) continue
        const payload = (await response.json()) as SeedPayload
        if (!payload.bookId || !Array.isArray(payload.entries)) continue
        onStatus?.(`正在导入《${payload.title}》（${payload.entries.length} 词）…`)
        await vocabService.importBook(payload.bookId, payload.title, payload.entries, 'excel')
        imported.push(payload.title)
      } catch {
        // 种子缺失（未生成/开发环境无文件）静默跳过，不阻塞启动。
        continue
      }
    }

    await reloadEntryCatalog()
    await database.settings.put({ key: 'vocabSeedsImportedVersion', value: SEEDS_VERSION })
    return { imported, skipped }
  },

  /** 强制重新导入（种子升级后使用）：清除标记并重导。 */
  async reimportAll(): Promise<void> {
    await database.settings.delete('vocabSeedsImportedVersion')
    await this.importSeedsIfNeeded()
  },
}
