// 口语话题卡包加载（与同义替换词包同一模式）：分组 JSON 动态加载、校验后一次性发布。
import { validateSpeakingDecks } from './parse'
import type { SpeakingDeck } from '@/models/speaking-practice'

const modules = import.meta.glob<{ default: SpeakingDeck[] }>('./decks/*.json')

let decks: SpeakingDeck[] | undefined
let loading: Promise<void> | undefined

export const SPEAKING_PACK_VERSION = 1

/** 幂等加载：并发调用共享同一次加载；失败后可重试。 */
export function ensureSpeakingPack(): Promise<void> {
  if (decks !== undefined) return Promise.resolve()
  if (loading === undefined) {
    loading = (async () => {
      const loaded: SpeakingDeck[] = []
      for (const [path, loader] of Object.entries(modules)) {
        const module = await loader()
        loaded.push(...validateSpeakingDecks(module.default, path))
      }
      decks = loaded
    })().catch((error: unknown) => {
      loading = undefined
      throw error
    })
  }
  return loading
}

/** 同步读取已加载的话题卡；未加载时抛错。 */
export function getSpeakingDecks(): SpeakingDeck[] {
  if (decks === undefined) throw new Error('口语话题卡尚未加载：请先 await ensureSpeakingPack()')
  return decks
}

export function findSpeakingDeck(id: string): SpeakingDeck | undefined {
  return getSpeakingDecks().find((deck) => deck.id === id)
}
