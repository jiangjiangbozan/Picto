// 学习状态模型（PRD 5.3）：这些数据才写 IndexedDB。
// 词包内容（Entry/Group/Pack）是只读静态数据，不入库，见 models/word-pack.ts。
import type { DictationMode, DictationPolicy } from '@/core/dictation'
import type { RecallStage } from '@/core/recall'

export type CardState = 'new' | 'learning' | 'review' | 'suspended'

export type Grade = 1 | 2 | 3

export type SchedulerVersion = 'simple-srs-v1'

/** 某个词条的 SRS 状态与到期时间，一期一条 Entry 对应一张 Card。 */
export interface Card {
  entryId: string
  state: CardState
  /** UTC 毫秒；new 状态下为 0。 */
  dueAt: number
  intervalDays: number
  easeFactor: number
  reps: number
  lapses: number
  lastGrade?: Grade
  lastReviewedAt?: number
  schedulerVersion: SchedulerVersion
  updatedAt: number
}

/** 每次评分与调度结果的不可变记录，只追加写入，不提供更新与删除接口。 */
export interface ReviewLog {
  id: string
  entryId: string
  grade: Grade
  reviewedAt: number
  previousDueAt: number
  nextDueAt: number
  sessionId: string
}

/** 生词来源：手动 / 阅读取词 / 听写错词 / 机考错题 / 外部导入。 */
export type NotebookSource = 'manual' | 'reading' | 'dictation' | 'exam' | 'external'

/** 生词本条目；MVP 不实现写入入口，表结构随 schema v1 一并建立。 */
export interface NotebookEntry {
  id: string
  originalText: string
  /** 未匹配词条时允许为空。 */
  entryId?: string
  context?: string
  source: NotebookSource
  createdAt: number
}

export type SessionMode = 'new' | 'review' | 'mixed' | 'light'

/** 一次连续学习过程：队列快照 + 进度游标，用于轮次小结与中断恢复。 */
export interface StudySession {
  id: string
  startedAt: number
  endedAt?: number
  mode: SessionMode
  queueEntryIds: string[]
  cursor: number
  gradeCounts: { again: number; good: number; easy: number }
  /** 非正常结束（被放弃、关闭页面后未恢复）；正常结束写入 endedAt。 */
  interrupted: boolean
}

export type ImageFeedbackRating = 'helpful' | 'mismatched'

/** 学习者对场景图的帮助度反馈（PRD 3.2 图像帮助度指标），只追加写入。 */
export interface ImageFeedback {
  id: string
  entryId: string
  /** 反馈时词条引用的图片文件名，用于区分“换图后”的旧反馈。 */
  imageFile: string
  rating: ImageFeedbackRating
  createdAt: number
}

/** 一次听写作答的不可变记录（PRD 8.1）：独立于 SRS 评分统计，只追加写入。 */
export interface DictationLog {
  id: string
  entryId: string
  mode: DictationMode
  policy: DictationPolicy
  /** 用户原始输入，保留证据便于复盘。 */
  answer: string
  correct: boolean
  createdAt: number
}

/** 回忆检查记录（PRD 10.2）：24 小时 / 7 日回忆结果，独立统计、只追加。 */
export interface RecallLog {
  id: string
  entryId: string
  stage: RecallStage
  recalled: boolean
  /** 该词条的首次评分时间快照（学习时刻），用于实验口径对齐。 */
  firstReviewedAt: number
  checkedAt: number
}

/** 人工审核决定（PRD 5.4）：AI 草稿经人工通过/驳回后才改变质量状态。 */
export interface WordReview {
  entryId: string
  status: 'accepted' | 'rejected'
  /** 驳回原因等备注，可空。 */
  note?: string
  reviewedAt: number
}

export type TypingMode = 'word' | 'article'

/** 一次打字练习的完成记录（第七阶段）：只追加，独立于 SRS 统计。 */
export interface TypingLog {
  id: string
  mode: TypingMode
  /** 单词模式=该轮词条数；文章模式=文章 id。 */
  sourceId: string
  wpm: number
  accuracy: number
  goalWpm: number
  durationMs: number
  totalChars: number
  errors: number
  /** 本轮打错字符分布（字符 → 次数），用于常错字符统计与建议；旧记录可能没有。 */
  errorCounts?: Record<string, number>
  createdAt: number
}
