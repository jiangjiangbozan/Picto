// 同义替换训练的数据模型（PRD 3.1 P2 同义替换训练：独立原创数据，不复刻任何现成词表）。
// 同义替换（paraphrase）是雅思听力/阅读命题的核心手法：题目几乎从不照抄原文，
// 而是把原文表达替换成同义表达。训练目标是在候选里识别语义等价的那一个。

/** 一个替换组：目标表达 + 正确替换 + 三个干扰项 + 原创例句（目标表达以 ___ 占位）。 */
export interface SynonymGroup {
  /** 全局唯一：syn-0001 起。 */
  id: string
  /** 目标表达（题面词/短语）。 */
  prompt: string
  /** 正确的同义替换。 */
  answer: string
  /** 恰好三个干扰项：同话题但语义不等价，保证四选一有区分度。 */
  distractors: [string, string, string]
  /** 目标表达的中文释义（判分后展示，帮助确认语义）。 */
  meaningZh: string
  /** 原创例句；目标表达位置用 ___ 占位，选项填入后语句成立。 */
  sentence: string
}

/** 一次练习作答记录（schema v10，只追加）：独立于 SRS 与机考成绩。 */
export interface SynonymLog {
  id: string
  groupId: string
  /** 判分时的题面快照；旧记录缺失时由界面按 groupId 回查，组被删除则显示「已删除」。 */
  prompt?: string
  /** 判分时的正确替换快照；同上，避免删除自制组后历史无法还原。 */
  answer?: string
  /** 判分时的中文释义快照（可选）。 */
  meaningZh?: string
  /** 判分前的标准化：小写 + trim + 空白折叠，与听写/生词本同口径。 */
  chosen: string
  correct: boolean
  createdAt: number
}

/** 用户自制的替换组（schema v11）：字段与静态 SynonymGroup 一致；用户自制即用户权威，不走审核闭环。 */
export interface SynonymCustomGroup {
  /** cus-0001 起，与静态组（syn-xxxx）共用出题管线。 */
  id: string
  prompt: string
  answer: string
  distractors: [string, string, string]
  meaningZh: string
  sentence: string
  /** prompt 命中词包/词书词条时自动关联；错题入生词本与复习计划时可直达词条。 */
  entryId?: string
  createdAt: number
  /** 最近一次编辑时间（schema v12）；旧记录升级时补为 createdAt，备份合并按它取舍。 */
  updatedAt?: number
}
