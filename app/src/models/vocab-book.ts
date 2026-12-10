// 词书（用户导入的词汇书）领域模型（schema v7）。
// 与静态词包（src/models/word-pack.ts，构建期内嵌、不入库）不同：
// 词书词条由用户在应用内从本地 Excel/PDF 导入，写入 IndexedDB。
// 版权边界：应用不内置任何商业词书内容，导入数据仅存本机浏览器（同 D39 红线）。

/** 词书来源：导入的 Excel/PDF。 */
export type VocabBookSource = 'excel' | 'pdf' | 'registered'

/**
 * 词书元数据。
 * 现有静态词包「雅思词汇真经」以 registered 形式注册展示，词条本身不入库（走内存词包）。
 */
export interface VocabBook {
  bookId: string
  title: string
  description?: string
  /** 词条总数（导入完成时写入）。 */
  wordCount: number
  source: VocabBookSource
  importedAt: number
}

/** 词书词条：结构与词包 Entry 对齐，保证学习系统可统一消费。 */
export interface VocabBookEntry {
  /** 稳定 ID，前缀区分词书，如 vb8000-000123。 */
  id: string
  bookId: string
  /** 词书内顺序号（1 起），浏览与排序依据。 */
  order: number
  lemma: string
  variants: string[]
  pos: string
  meaningZh: string
  source: 'user'
  qualityStatus: 'accepted'
}

/** 导入预览用的原始词条（入库前，order/id 由导入器分配）。 */
export interface ParsedVocabEntry {
  lemma: string
  pos: string
  meaningZh: string
  /** 源文件行号（Excel 行号 / PDF 行号），预览表展示与问题排查用。 */
  line?: number
}

export interface VocabParseResult {
  entries: ParsedVocabEntry[]
  /** 解析中被丢弃的行（含原因），预览确认时提示。 */
  skipped: Array<{ line?: number; text: string; reason: string }>
}

/** 常用词书 ID 约定（导入对话框的快捷选项）。 */
export const KNOWN_BOOK_IDS = {
  zhenjing: 'ielts-zhenjing',
  core8000: 'ielts-8000',
  full9400: 'ielts-9400',
} as const
