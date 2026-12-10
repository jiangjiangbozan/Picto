// 雅思机考模拟领域模型（新增板块）。
// 套题内容（Paper / Passage / Question）是只读静态 JSON（src/packs/exam），不入库；
// 只有答题过程（Attempt）与用户导入的套题写入 IndexedDB（schema v6，见 docs/architecture.md D39）。
// 版权红线：内置套题仅为自编示例，不内置、不爬取《剑桥雅思真题》等受版权保护的内容。

/** 机考四个分项，按正式考试顺序排列。 */
export type ExamModule = 'listening' | 'reading' | 'writing' | 'speaking'

/** 题型：前五种为客观题（自动批改），后两种只记录作答不做评分。 */
export type ExamQuestionKind =
  | 'single-choice'
  | 'fill-blank'
  | 'true-false-not-given'
  | 'yes-no-not-given'
  | 'matching'
  | 'essay'
  | 'speaking'

/** 听力音源：优先使用打包的音频文件，其次用资料库里的本地音频（resourceId），
 *  两者都缺省时由浏览器语音合成朗读 transcript。
 *  说明：TTS 没有口音与连读，只能作为兜底；练考场听力必须绑定真实音频。 */
export interface ExamAudio {
  /** 相对 public 的音频路径，如 /assets/exam/academic-01-p1.mp3；示例套题未附带音频。 */
  file?: string
  /** 资料库 resourceFiles 的记录 ID：用户自行导入的正版音频，仅存本机。 */
  resourceId?: string
  /** 听力原文：既作为合成语音的朗读脚本，也是浏览器无法合成时的可见兜底。 */
  transcript: string
}

export interface ExamQuestion {
  id: string
  /** 卷面题号；写作/口语为模块内序号。 */
  number: number
  kind: ExamQuestionKind
  /** 题干；填空题的题干直接包含一个空位描述（如 “The pool opens at ______ on weekdays.”）。 */
  prompt: string
  /** 选择/匹配题的候选选项，按数组顺序编号 A/B/C…；匹配题选项自带 i/ii/iii…。 */
  options?: string[]
  /** 客观题标准答案；数组内任一项与作答归一化后相同即判对（大小写/空格容错）。 */
  answer?: string[]
  /** 写作任务最低字数。 */
  minWords?: number
  /** 写作/口语的要点提示。 */
  bullets?: string[]
  /** 机考配图（写作 Task 1 的图表/地图）在 examAssets 表的记录 ID；表格导入不支持图片，需在列表页绑定。 */
  imageAssetId?: string
  /** 逐题回顾中的解析（可选）。 */
  explanation?: string
}

export interface ExamPart {
  id: string
  title: string
  /** 题组说明，如 “Questions 1–6: Complete the notes below.”。 */
  instruction: string
  /** 题组共享的选项框（匹配题、标题匹配、多题共用选项时使用）；单题选项写在 question.options。 */
  options?: string[]
  audio?: ExamAudio
  /** 阅读题组引用的文章 id，必须在所属分项的 passages 中存在。 */
  passageId?: string
  questions: ExamQuestion[]
}

export interface ExamPassage {
  id: string
  title: string
  /** 段落正文，按段落切分便于左右分屏阅读。 */
  paragraphs: string[]
}

export interface ExamSection {
  id: string
  module: ExamModule
  title: string
  /** 该分项限时（秒）：听力 30 分钟、阅读 60 分钟、写作 60 分钟、口语 14 分钟。 */
  durationSeconds: number
  passages: ExamPassage[]
  parts: ExamPart[]
}

export interface ExamPaper {
  paperId: string
  version: number
  title: string
  subtitle: string
  /** 版权与来源说明，必填，避免示例套题被误认为真题。 */
  copyright: string
  /** drill=错题重练卷：题量少、限时按题量折算，不能与整套真题放在同一张趋势图里比较。 */
  origin?: 'drill'
  sections: ExamSection[]
}

/** 导入到本地的套题记录（内置套题不入库，直接来自打包 JSON）。 */
export interface ExamPaperRecord {
  paperId: string
  paper: ExamPaper
  importedAt: number
  /** drill=由错题自动生成的重练卷：列表页不展示，重新生成时整批清理。 */
  origin?: 'drill'
}

/** 单个分项的计时与完成状态。 */
export interface ExamSectionProgress {
  /** 剩余毫秒；开始时为分项总时长，作答中按秒递减并落库。 */
  remainingMs: number
  /** 该分项结束时写入的实际用时（毫秒）。 */
  spentMs?: number
  /** 分项提交时刻（UTC 毫秒）。 */
  finishedAt?: number
}

export type ExamAttemptStatus = 'in-progress' | 'submitted'

/** 作答方式：section=分项练习（可自由切换、可分项暂停）；full=整场模考（单向推进、离开即交卷）。 */
export type ExamAttemptMode = 'section' | 'full'

/** 单题作答时间元数据（时间诊断用）：首次作答与最后一次修改的时刻。 */
export interface ExamAnswerMeta {
  answeredAt: number
  updatedAt: number
}

/** 写作历史稿件（多稿迭代用）：只存当时文本快照与词数，不携带评分。 */
export interface EssayDraft {
  text: string
  words: number
  savedAt: number
}

/** 一次机考作答过程：计时快照 + 全部作答 + 成绩单快照。 */
export interface ExamAttempt {
  id: string
  paperId: string
  paperTitle: string
  /** 从套题复制过来的来源标记；drill 重练卷不参与成绩趋势与题型正确率。 */
  origin?: 'drill'
  /** 缺省视为 section：早期作答记录没有该字段，按分项练习恢复。 */
  mode?: ExamAttemptMode
  status: ExamAttemptStatus
  /** 当前所在分项，用于中断后从原处分项恢复。 */
  currentModule: ExamModule
  sections: Record<ExamModule, ExamSectionProgress>
  /** 题号 → 作答原文；写作保存全文，口语保存记录要点。 */
  answers: Record<string, string>
  /** 题号 → 作答时间元数据；时间诊断数据源。早期作答没有该字段，成绩单如实显示「未采集」。 */
  answerMeta?: Record<string, ExamAnswerMeta>
  /** 题号 → 写作 rubric 自评勾选结果（core/writingRubric）；只记录自评，不产出分数。 */
  rubric?: Record<string, { checks: Record<string, boolean>; ratedAt: number }>
  /** 题号 → 写作历史稿件（用户主动存稿）：支持「写→评→改」的多稿迭代，不改写作答正文。 */
  essayDrafts?: Record<string, EssayDraft[]>
  startedAt: number
  updatedAt: number
  submittedAt?: number
  result?: ExamResult
}

/** 逐题回顾条目：提交时快照，成绩单不依赖套题文件后续是否被替换或删除。 */
export interface ExamReviewItem {
  questionId: string
  number: number
  module: ExamModule
  partTitle: string
  kind: ExamQuestionKind
  prompt: string
  options?: string[]
  /** 写作 Task 1 配图在 examAssets 的 ID；成绩单按需取图，图被删则显示缺失提示。 */
  imageAssetId?: string
  response: string
  accepted: string[]
  /** 客观题判分结果；写作/口语为 undefined（只记录）。 */
  correct?: boolean
  explanation?: string
}

export interface ExamSectionScore {
  module: ExamModule
  title: string
  /** 客观题正确数；写作/口语为 0。 */
  correct: number
  /** 客观题总数；写作/口语为任务数。 */
  total: number
  /** 换算 band；写作/口语未自动评分，为 null。 */
  band: number | null
  /** 实际用时（毫秒）。 */
  spentMs: number
  /** 写作/口语为 recorded，仅记录不评分。 */
  status: 'scored' | 'recorded'
  /** 写作总词数 / 口语已作答条数，用于成绩单展示。 */
  note?: string
}

export interface ExamResult {
  sections: ExamSectionScore[]
  objectiveCorrect: number
  objectiveTotal: number
  listeningBand: number | null
  readingBand: number | null
  /** 仅按已评分模块估算的参考总分；含未评分模块时为 null。 */
  estimatedOverallBand: number | null
  /** 未自动评分的模块，成绩单需明确标注。 */
  pendingModules: ExamModule[]
  submittedAt: number
  review: ExamReviewItem[]
}

/** 口语自评四项（1–5 分），由考生自己对录音打分；产品不做自动评分。 */
export interface SpeakingRatings {
  fluency: number
  vocabulary: number
  grammar: number
  pronunciation: number
}

export const SPEAKING_RATING_LABELS: Record<keyof SpeakingRatings, string> = {
  fluency: '流利度',
  vocabulary: '词汇',
  grammar: '语法',
  pronunciation: '发音',
}

/**
 * 一次口语作答录音（schema v8）：Blob 直接入库，仅存本机、不进 JSON 备份。
 * 录音不可重建（与资料库 PDF/音频不同），清空数据时一并清空，避免留下孤立音频。
 */
export interface SpeakingRecording {
  id: string
  attemptId: string
  questionId: string
  blob: Blob
  durationMs: number
  createdAt: number
  ratings?: SpeakingRatings
}

/**
 * 机考配图（schema v9）：写作 Task 1 的图表、地图、流程图等。
 * 用户从本机选图后以 Blob 入库，题目只保存 assetId；不进 JSON 备份（走媒体备份包）。
 */
export interface ExamAsset {
  id: string
  /** 所属导入套题；内置套题只读，不允许绑定。 */
  paperId: string
  questionId: string
  mimeType: string
  sizeBytes: number
  blob: Blob
  importedAt: number
}
