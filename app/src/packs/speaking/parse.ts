// 口语话题卡包（packs/speaking）：自编原创话题卡，Part1 简答 / Part2 独白 / Part3 讨论。
// 边界校验（纯函数）：结构、字段、id 唯一；题目文本非空。
import type { SpeakingDeck } from '@/models/speaking-practice'

export function validateSpeakingDecks(input: unknown, source: string): SpeakingDeck[] {
  if (!Array.isArray(input)) throw new Error(`${source}：数据不是数组`)
  const seen = new Set<string>()
  return input.map((raw, index) => {
    const where = `${source}[${index}]`
    if (typeof raw !== 'object' || raw === null) throw new Error(`${where}：条目不是对象`)
    const deck = raw as Partial<SpeakingDeck>
    if (typeof deck.id !== 'string' || !/^spk-\d{3}$/.test(deck.id)) {
      throw new Error(`${where}：id 缺失或不符合 spk-001 格式`)
    }
    if (seen.has(deck.id)) throw new Error(`${where}：id 重复（${deck.id}）`)
    seen.add(deck.id)
    if (typeof deck.title !== 'string' || deck.title.trim().length === 0) {
      throw new Error(`${where}：title 缺失或为空`)
    }
    if (!Array.isArray(deck.part1) || deck.part1.length < 2 || deck.part1.some((item) => typeof item !== 'string' || item.trim().length === 0)) {
      throw new Error(`${where}：part1 需要至少两条非空问题`)
    }
    const part2 = deck.part2
    if (typeof part2 !== 'object' || part2 === null || typeof part2.topic !== 'string' || part2.topic.trim().length === 0) {
      throw new Error(`${where}：part2.topic 缺失或为空`)
    }
    if (!Array.isArray(part2.prompts) || part2.prompts.length < 2 || part2.prompts.some((item) => typeof item !== 'string' || item.trim().length === 0)) {
      throw new Error(`${where}：part2.prompts 需要至少两条非空要点`)
    }
    if (!Array.isArray(deck.part3) || deck.part3.length < 2 || deck.part3.some((item) => typeof item !== 'string' || item.trim().length === 0)) {
      throw new Error(`${where}：part3 需要至少两条非空问题`)
    }
    return {
      id: deck.id,
      title: deck.title.trim(),
      part1: deck.part1.map((item) => item.trim()),
      part2: { topic: part2.topic.trim(), prompts: part2.prompts.map((item) => item.trim()) },
      part3: deck.part3.map((item) => item.trim()),
    }
  })
}
