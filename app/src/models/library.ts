// 资料库领域模型（schema v7）：用户本地导入的雅思真题/解析 PDF 与听力音频。
// 文件以 Blob 存 IndexedDB，仅存本机、不上传（同 D39 版权红线）；
// 体积大（音频约 GB 级），不纳入 JSON 备份，删除或清库后可经导入功能恢复。

/** 资料类型：真题卷 / 解析讲义 / 听力音频。 */
export type ResourceKind = 'exam-paper' | 'analysis' | 'audio'

/** 细分模块（解析与音频可细分；真题卷为整册归 general）。 */
export type ResourceModule = 'listening' | 'reading' | 'writing' | 'speaking' | 'general'

/** 一条资料文件记录（Blob 直接入库）。 */
export interface ResourceFile {
  /** 稳定 ID，如 res-<bookNo>-<kind>-<随机>。 */
  id: string
  kind: ResourceKind
  /** 剑桥册号 1-19；无法识别时为 null（「未归类」分组）。 */
  bookNo: number | null
  module: ResourceModule
  /** 音频专属：Test 号与 Part/Section 号（1-4），非音频为 null。 */
  testNo: number | null
  sectionNo: number | null
  /** 展示标题（不含扩展名的文件名）。 */
  title: string
  /** 原始文件名（含扩展名），重复导入去重依据之一。 */
  fileName: string
  mimeType: string
  sizeBytes: number
  blob: Blob
  importedAt: number
}

/** 列表展示行（不含 Blob）。 */
export type ResourceFileMeta = Omit<ResourceFile, 'blob'>

/** 扫描归类结果：对用户选择的文件做识别后的预览行。 */
export interface ScannedResource {
  file: File
  /** 相对选择目录的路径（webkitdirectory 提供的 webkitRelativePath）。 */
  relativePath: string
  kind: ResourceKind
  bookNo: number | null
  module: ResourceModule
  testNo: number | null
  sectionNo: number | null
  /** 归类置信：true=识别成功，false=归入「未归类」。 */
  recognized: boolean
}
