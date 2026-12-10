// 词包静态数据模型（PRD 5.3）。
// 词包是只读内容，构建期随应用分发并直接 import 建内存索引，不写 IndexedDB；
// 一条 Entry 对应一个待学习义项，一期不拆分 Lexeme / WordSense 等多层领域模型。

export type EntrySource = 'curated' | 'dictionary' | 'ai' | 'user'

export type QualityStatus = 'unreviewed' | 'accepted' | 'rejected'

export interface Phonetic {
  uk?: string
  us?: string
}

export interface Entry {
  /** 稳定 ID，不使用 lemma 作为主键。 */
  id: string
  packId: string
  lemma: string
  /** 已确认可接受的拼写变体。 */
  variants: string[]
  pos: string
  meaningZh: string
  phonetic?: Phonetic
  example?: string
  exampleZh?: string
  groupId: string
  /** AI 助记钩子（第 2 周加入），缺省时卡片背面隐藏该项。 */
  mnemonic?: string
  /** 静态资源文件名（第 2 周加入），缺省时卡片背面隐藏图片区。 */
  imageFile?: string
  /** 话题标签（可选，数据管线逐词精标）；缺省时按词群→话题静态归纳（core/topics）。 */
  topic?: string
  /** 词频档位（可选，1=最高频 2=次高频 3=长尾，数据管线标注）；缺省表示未标注。 */
  frequency?: 1 | 2 | 3
  source: EntrySource
  qualityStatus: QualityStatus
}

export interface PackGroup {
  id: string
  title: string
  description?: string
}

export interface WordPack {
  packId: string
  version: number
  title: string
  description?: string
  groups: PackGroup[]
  entries: Entry[]
}
