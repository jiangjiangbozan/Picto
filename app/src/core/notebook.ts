// 生词本核心纯函数（PRD 8.4 / 9.2 术语表）：
// 错词/生词入本时用标准化原词形精确匹配词包，命中则关联 entryId；
// 不做 s/es/ed/ing 之类的词形还原，短语始终保留原文、无法匹配时 entryId 留空由用户手动关联。
import type { Entry } from '@/models/word-pack'

/** 文本标准化：首尾去空格、内部多余空格折叠、统一小写（与听写判分同一口径）。 */
export function normalizeLemmaText(text: string): string {
  return text.replace(/\s+/g, ' ').trim().toLowerCase()
}

/** 用标准化原词形精确匹配词包（lemma + variants），不匹配返回 undefined。 */
export function matchEntryByLemma(entries: Entry[], text: string): Entry | undefined {
  const normalized = normalizeLemmaText(text)
  if (!normalized) return undefined
  return entries.find((entry) =>
    [entry.lemma, ...entry.variants].some((spelling) => normalizeLemmaText(spelling) === normalized),
  )
}
