// 同义替换词包边界校验（纯函数）：结构、字段、id 唯一、干扰项恰好三个、例句含占位符。
// 与词包 validatePack 同一风格：校验失败抛 Error（message 面向用户），通过后返回只读数据。
import type { SynonymGroup } from '@/models/synonym'

function nonEmpty(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

/**
 * 单条替换组校验：通过则返回规整后的字段（trim + 类型收紧），失败抛出面向用户的错误。
 * 供文件级 validateSynonymGroups 与「自制替换组」表单共用同一口径。
 */
export function validateOneSynonymGroup(raw: unknown, label: string): SynonymGroup {
  if (typeof raw !== 'object' || raw === null) throw new Error(`${label}：条目不是对象`)
  const group = raw as Partial<SynonymGroup>
  if (!nonEmpty(group.prompt) || !nonEmpty(group.answer) || !nonEmpty(group.meaningZh) || !nonEmpty(group.sentence)) {
    throw new Error(`${label}：prompt / answer / meaningZh / sentence 存在缺失或空值`)
  }
  if (!Array.isArray(group.distractors) || group.distractors.length !== 3) {
    throw new Error(`${label}：干扰项必须恰好三个`)
  }
  const distractors: string[] = group.distractors
  if (distractors.some((item) => !nonEmpty(item))) {
    throw new Error(`${label}：干扰项存在空值`)
  }
  const candidates = [group.answer, ...distractors].map((item) => item.trim().toLowerCase())
  if (new Set(candidates).size !== 4) {
    throw new Error(`${label}：正确项与干扰项存在重复`)
  }
  if (!group.sentence.includes('___')) {
    throw new Error(`${label}：例句缺少 ___ 占位符`)
  }
  return {
    id: '',
    prompt: group.prompt.trim(),
    answer: group.answer.trim(),
    distractors: [distractors[0] ?? '', distractors[1] ?? '', distractors[2] ?? ''].map((item) => item.trim()) as [
      string,
      string,
      string,
    ],
    meaningZh: group.meaningZh.trim(),
    sentence: group.sentence.trim(),
  }
}

export function validateSynonymGroups(input: unknown, source: string): SynonymGroup[] {
  if (!Array.isArray(input)) throw new Error(`${source}：数据不是数组`)
  const seen = new Set<string>()
  const result: SynonymGroup[] = []
  input.forEach((raw, index) => {
    const where = `${source}[${index}]`
    if (typeof raw !== 'object' || raw === null) throw new Error(`${where}：条目不是对象`)
    const group = raw as Partial<SynonymGroup>
    if (typeof group.id !== 'string' || !/^syn-\d{4}$/.test(group.id)) {
      throw new Error(`${where}：id 缺失或不符合 syn-0001 格式`)
    }
    if (seen.has(group.id)) throw new Error(`${where}：id 重复（${group.id}）`)
    seen.add(group.id)
    // 复用单条校验的语义口径；id 已单独校验，这里忽略返回值中的占位 id。
    result.push({ ...validateOneSynonymGroup(raw, where), id: group.id })
  })
  return result
}
