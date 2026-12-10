// 同义替换词包加载（与机考套题同一模式）：manifest 级轻量引入，分组 JSON 经
// import.meta.glob 动态加载成独立 chunk；全部校验通过后一次性发布，未加载时同步查询抛错。
import { validateSynonymGroups } from './parse'
import type { SynonymGroup } from '@/models/synonym'

const modules = import.meta.glob<{ default: SynonymGroup[] }>('./groups/*.json')

let groups: SynonymGroup[] | undefined
let loading: Promise<void> | undefined

export const SYNONYM_PACK_VERSION = 1

/** 幂等加载：并发调用共享同一次加载；失败后可重试（loading 置回 undefined）。 */
export function ensureSynonymPack(): Promise<void> {
  if (groups !== undefined) return Promise.resolve()
  if (loading === undefined) {
    loading = (async () => {
      const loaded: SynonymGroup[] = []
      for (const [path, loader] of Object.entries(modules)) {
        const module = await loader()
        loaded.push(...validateSynonymGroups(module.default, path))
      }
      groups = loaded
    })().catch((error: unknown) => {
      loading = undefined
      throw error
    })
  }
  return loading
}

/** 同步读取已加载的替换组；未加载时抛错（与 getPack() 同一口径）。 */
export function getSynonymGroups(): SynonymGroup[] {
  if (groups === undefined) throw new Error('同义替换词包尚未加载：请先 await ensureSynonymPack()')
  return groups
}

/** 按 id 查找替换组（结果页回看用）。 */
export function findSynonymGroup(id: string): SynonymGroup | undefined {
  return getSynonymGroups().find((group) => group.id === id)
}
