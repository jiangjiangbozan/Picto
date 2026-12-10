// 词条目录：静态词包 + 用户导入词书的统一词条入口。
// 词包按需加载后仍是内存索引（packs/environment-60，D44）；词书词条存 IndexedDB
// （schema v7 的 vocabEntries，可达 1.7 万条）。为避免把同步假设异步化渗透到十余个
// 调用点（调研见 plans/ielts-import-plan.md），这里在启动时把词书词条一次性预载进
// 内存 Map（每条约 200B，1.7 万条约 4MB，可接受），之后所有查询保持同步 O(1)。
import type { Entry } from '@/models/word-pack'
import { ensurePack, getEntry as getPackEntry, getPack } from '@/packs/environment-60'
import { database } from '@/db/database'

let catalogCache: Map<string, Entry> | null = null
let catalogPromise: Promise<Map<string, Entry>> | null = null
/** 词包 + 词书的合并结果缓存（D44）：目录重建时置空，避免每次调用都重新拼接数组。 */
let allCache: Entry[] | null = null
/** 目录重建通知：首页等已挂载页面据此刷新总数，不必轮询或整页重载。 */
const changeListeners = new Set<() => void>()

/** 订阅目录重建（返回取消订阅函数）；回调在缓存已更新后同步执行。 */
export function onEntryCatalogChange(listener: () => void): () => void {
  changeListeners.add(listener)
  return () => changeListeners.delete(listener)
}

/** 把词书词条行转换为统一 Entry 结构（缺失字段按「无」处理）。 */
function toEntry(row: {
  id: string
  bookId: string
  lemma: string
  pos: string
  meaningZh: string
}): Entry {
  return {
    id: row.id,
    packId: row.bookId,
    lemma: row.lemma,
    variants: [],
    pos: row.pos,
    meaningZh: row.meaningZh,
    groupId: '',
    source: 'user',
    qualityStatus: 'accepted',
  }
}

/** 预载词书词条到内存目录（幂等：已有缓存直接返回）。以词包加载为前置（D44）。 */
export function ensureEntryCatalog(): Promise<Map<string, Entry>> {
  if (catalogCache) return Promise.resolve(catalogCache)
  if (!catalogPromise) {
    catalogPromise = ensurePack()
      .then(() => database.vocabEntries.toArray())
      .then((rows) => {
        const map = new Map<string, Entry>()
        for (const row of rows) map.set(row.id, toEntry(row))
        allCache = null
        catalogCache = map
        return map
      })
  }
  return catalogPromise
}

/** 导入/删除词书后刷新缓存（全量重建，1.7 万条毫秒级），并通知已挂载页面。 */
export async function reloadEntryCatalog(): Promise<void> {
  catalogCache = null
  catalogPromise = null
  allCache = null
  await ensureEntryCatalog()
  for (const listener of changeListeners) listener()
}

/** 统一词条查询：先查静态词包，再查词书目录。须先 ensureEntryCatalog。 */
export function findEntry(entryId: string): Entry | undefined {
  return getPackEntry(entryId) ?? catalogCache?.get(entryId)
}

/** 全量词条：词包 + 词书（供新词池、听写抽样、生词本匹配等遍历场景）。须先 ensureEntryCatalog。
 *  返回的是共享的缓存数组，调用方只能读取或派生新数组，禁止就地修改（排序、splice 等）。 */
export function allEntries(): Entry[] {
  if (!catalogCache) return getPack().entries
  allCache ??= [...getPack().entries, ...catalogCache.values()]
  return allCache
}

/** 词书词条是否已载入（测试与调试用）。 */
export function isCatalogReady(): boolean {
  return catalogCache !== null
}
