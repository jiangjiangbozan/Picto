// 词包引导（PRD 5.3 词包升级规则）：
// 首次启动写入包版本；版本变化时用新词包覆盖内存索引（索引随构建产物更新），
// 校验所有卡片引用的词条是否仍存在，失效卡片标记为 suspended，
// 由用户在设置页“孤立卡片”列表中处理——不静默丢弃复习历史。
import { database } from '@/db/database'
import { getPack } from '@/packs/environment-60'
import { allEntries } from '@/services/entryCatalog'
import { settingsService } from '@/services/settingsService'

export interface PackVersionChange {
  fromVersion: number
  toVersion: number
  suspendedEntryIds: string[]
}

export async function bootstrapPack(): Promise<PackVersionChange | null> {
  const pack = getPack()
  const storedVersion = await settingsService.getPackVersion()
  if (storedVersion === undefined) {
    await settingsService.setPackVersion(pack.version)
    return null
  }
  if (storedVersion === pack.version) return null

  const suspendedEntryIds = await syncPackData()
  await settingsService.setPackVersion(pack.version)
  return {
    fromVersion: storedVersion,
    toVersion: pack.version,
    suspendedEntryIds,
  }
}

/** 校验所有卡片引用的词条是否仍存在（词包 ∪ 已导入词书目录），失效卡片标记 suspended。 */
export async function syncPackData(): Promise<string[]> {
  const validEntryIds = new Set(allEntries().map((entry) => entry.id))
  const cards = await database.cards.toArray()
  const orphaned = cards.filter((card) => card.state !== 'suspended' && !validEntryIds.has(card.entryId))
  if (orphaned.length > 0) {
    const now = Date.now()
    await database.cards.bulkPut(
      orphaned.map((card) => ({ ...card, state: 'suspended' as const, updatedAt: now })),
    )
  }
  return orphaned.map((card) => card.entryId)
}
