// 雅思机考模拟服务：套题解析与按需加载、作答过程持久化、交卷批改与成绩单落库。
// 内置套题来自 src/packs/exam 打包 JSON（只读、按需分包），用户导入的套题入库 examPapers；
// 作答过程与成绩单入库 examAttempts（schema v6）。写作/口语只记录，不自动评分。
import { database } from '@/db/database'
import type {
  ExamAsset,
  ExamAttempt,
  ExamAttemptMode,
  ExamAudio,
  ExamModule,
  ExamPaper,
  ExamPaperRecord,
  ExamQuestion,
  ExamResult,
} from '@/models/exam'
import { EXAM_MODULE_ORDER, buildExamResult, nextModule } from '@/core/exam'
import { buildDrillPaper } from '@/core/examWrong'
import { slowQuestionIdsOf } from '@/core/examTiming'
import { parseExamSheet } from '@/core/examSheet'
import type { ExamSheetResult } from '@/core/examSheet'
import { findExamPack, listExamPacks, loadExamPack, parseExamPaper } from '@/packs/exam'
import type { ExamPackSummary } from '@/packs/exam'

/** 套题来源：内置示例或用户导入。 */
export type ExamPaperSource = 'builtin' | 'imported'

export interface ExamPaperListItem extends ExamPackSummary {
  source: ExamPaperSource
}

/** 重练卷管理项：hasAttempt 含未完成作答；attemptCount/lastAccuracy 只统计已交卷的客观题结果。 */
export interface DrillListItem extends ExamPaperRecord {
  hasAttempt: boolean
  attemptCount: number
  lastAccuracy: number | null
  /** 最近五次已交卷记录（最近在前），用于看单次趋势；不含未完成作答。 */
  recentAttempts: Array<{ id: string; submittedAt: number; accuracy: number | null }>
}

/** 单张机考配图的大小上限：手机拍的图通常 2–5MB，超过 8MB 说明没压过，直接拒绝。 */
export const MAX_EXAM_IMAGE_BYTES = 8 * 1024 * 1024
/** 重练卷保留份数：错题卷与慢题卷可以并存，按导入时间保留最近的几份。 */
export const KEEP_DRILL_PAPERS = 3
/** 允许的配图类型：浏览器原生可渲染的四种。 */
const EXAM_IMAGE_MIME_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'] as const

/** 建卷时的初始分项进度：四个分项都从各自限时开始倒数。 */
function initialSections(paper: ExamPaper): Record<ExamModule, { remainingMs: number }> {
  const sections = {} as Record<ExamModule, { remainingMs: number }>
  for (const section of paper.sections) {
    sections[section.module] = { remainingMs: section.durationSeconds * 1000 }
  }
  return sections
}

/**
 * 把页码里可能带响应式 Proxy 的对象展开成可结构化克隆的普通对象再入库，
 * 避免 Dexie 抛 DataCloneError（与 typingService 同一做法）。
 */
function toPlainAttempt(attempt: ExamAttempt): ExamAttempt {
  // 分项进度是嵌套对象，浅拷贝仍会保留 Vue 响应式 Proxy，必须逐项展开再交给 Dexie。
  const sections = Object.fromEntries(
    EXAM_MODULE_ORDER.filter((module) => attempt.sections[module] !== undefined).map((module) => [
      module,
      { ...attempt.sections[module] },
    ]),
  ) as ExamAttempt['sections']
  return {
    id: attempt.id,
    paperId: attempt.paperId,
    paperTitle: attempt.paperTitle,
    ...(attempt.origin === undefined ? {} : { origin: attempt.origin }),
    ...(attempt.mode === undefined ? {} : { mode: attempt.mode }),
    status: attempt.status,
    currentModule: attempt.currentModule,
    sections,
    answers: { ...attempt.answers },
    ...(attempt.answerMeta === undefined ? {} : { answerMeta: { ...attempt.answerMeta } }),
    ...(attempt.rubric === undefined ? {} : { rubric: { ...attempt.rubric } }),
    ...(attempt.essayDrafts === undefined ? {} : { essayDrafts: { ...attempt.essayDrafts } }),
    startedAt: attempt.startedAt,
    updatedAt: attempt.updatedAt,
    ...(attempt.submittedAt === undefined ? {} : { submittedAt: attempt.submittedAt }),
    ...(attempt.result === undefined ? {} : { result: attempt.result }),
  }
}

/** 汇总套题的题量信息，导入套题列表需要与内置清单同构。 */
function summarizePaper(paper: ExamPaper): Omit<ExamPackSummary, 'paperId' | 'file' | 'title' | 'subtitle' | 'copyright'> {
  const count = (module: 'listening' | 'reading' | 'writing' | 'speaking'): number =>
    paper.sections
      .filter((section) => section.module === module)
      .reduce((sum, section) => sum + section.parts.reduce((acc, part) => acc + part.questions.length, 0), 0)
  const minutes = paper.sections.reduce((sum, section) => sum + Math.round(section.durationSeconds / 60), 0)
  return {
    listeningQuestions: count('listening'),
    readingQuestions: count('reading'),
    writingTasks: count('writing'),
    speakingTasks: count('speaking'),
    totalMinutes: minutes,
  }
}

/** 在套题里定位一道题并按需改写；找不到直接报错，避免静默改错卷。 */
function mapQuestion(paper: ExamPaper, questionId: string, update: (question: ExamQuestion) => ExamQuestion): ExamPaper {
  let matched = false
  const sections = paper.sections.map((section) => ({
    ...section,
    parts: section.parts.map((part) => ({
      ...part,
      questions: part.questions.map((question) => {
        if (question.id !== questionId) return question
        matched = true
        return update(question)
      }),
    })),
  }))
  if (!matched) throw new Error(`套题里找不到题目：${questionId}`)
  return { ...paper, sections }
}

export const examService = {
  /** 套题列表：内置清单 + 用户导入，按标题排序，导入的排在前面；错题重练卷不进列表。 */
  async listPapers(): Promise<ExamPaperListItem[]> {
    const imported = await database.examPapers.toArray()
    const importedItems: ExamPaperListItem[] = imported
      .filter((record) => record.origin !== 'drill')
      .map((record) => ({
        paperId: record.paper.paperId,
        file: '',
        title: record.paper.title,
        subtitle: record.paper.subtitle,
        copyright: record.paper.copyright,
        ...summarizePaper(record.paper),
        source: 'imported',
      }))
    const builtinItems: ExamPaperListItem[] = listExamPacks().map((item) => ({ ...item, source: 'builtin' }))
    return [...importedItems, ...builtinItems]
  },

  /** 读取套题正文：先查导入库，再查内置清单并按需动态加载。 */
  async loadPaper(paperId: string): Promise<ExamPaper> {
    const record = await database.examPapers.get(paperId)
    if (record) return record.paper
    if (!findExamPack(paperId)) throw new Error(`找不到套题：${paperId}`)
    return loadExamPack(paperId)
  },

  /** 导入外部 JSON 套题：先做边界校验，通过后写库；同 paperId 覆盖导入版本。 */
  async importPaper(raw: unknown): Promise<ExamPaperRecord> {
    const paper = parseExamPaper(raw)
    const record: ExamPaperRecord = { paperId: paper.paperId, paper, importedAt: Date.now() }
    await database.examPapers.put(record)
    return record
  },

  /**
   * 预览题库表格：只解析与校验，不写库，供导入前确认题目数量与警告。
   * 表格转换完之后仍走 parseExamPaper，与 JSON 导入共用同一套边界校验。
   */
  async previewSheet(rows: unknown[][]): Promise<ExamSheetResult> {
    const result = parseExamSheet(rows)
    // parseExamPaper 接收的是套题对象本身（与内置 JSON 同构），不是 { paper } 包裹。
    const paper = parseExamPaper(result.paper)
    return { ...result, paper }
  },

  /** 导入题库表格：先预览校验，通过后整份写库，同 paperId 覆盖旧版本。 */
  async importSheet(rows: unknown[][]): Promise<ExamPaperRecord> {
    const { paper } = await examService.previewSheet(rows)
    const record: ExamPaperRecord = { paperId: paper.paperId, paper, importedAt: Date.now() }
    await database.examPapers.put(record)
    return record
  },

  /** 删除导入套题：连同其配图 Blob 一起清理，作答记录保留（成绩单是独立快照）。 */
  async removeImportedPaper(paperId: string): Promise<void> {
    const assets = await database.examAssets.where('paperId').equals(paperId).toArray()
    await database.transaction('rw', [database.examPapers, database.examAssets], async () => {
      await database.examAssets.bulkDelete(assets.map((asset) => asset.id))
      await database.examPapers.delete(paperId)
    })
  },

  /** 新建一次作答：不落库，由页面在首次交互或离开时保存，避免误建空记录。 */
  createAttempt(paper: ExamPaper, now: number, mode?: ExamAttemptMode): ExamAttempt {
    const first = paper.sections[0]?.module
    if (!first) throw new Error('套题缺少分项，无法开始作答')
    return {
      id: crypto.randomUUID(),
      paperId: paper.paperId,
      paperTitle: paper.title,
      ...(paper.origin === undefined ? {} : { origin: paper.origin }),
      ...(mode === undefined || mode === 'section' ? {} : { mode }),
      status: 'in-progress',
      currentModule: first,
      sections: initialSections(paper) as ExamAttempt['sections'],
      answers: {},
      startedAt: now,
      updatedAt: now,
    }
  },

  /** 落库（新建或覆盖），返回保存后的普通对象。 */
  async saveAttempt(attempt: ExamAttempt): Promise<ExamAttempt> {
    const plain = toPlainAttempt({ ...attempt, updatedAt: Date.now() })
    await database.examAttempts.put(plain)
    return plain
  },

  async getAttempt(id: string): Promise<ExamAttempt | undefined> {
    return database.examAttempts.get(id)
  },

  /** 某套题的全部作答记录，最近的在前，用于套题卡上的“继续作答/查看成绩”。 */
  async listAttempts(paperId: string): Promise<ExamAttempt[]> {
    const rows = await database.examAttempts.where('paperId').equals(paperId).toArray()
    return rows.sort((a, b) => b.startedAt - a.startedAt)
  },

  /** 最近一次未完成的作答，用于恢复机考；整场与分项互不串卷（mode 缺省为分项练习）。 */
  async findResumableAttempt(paperId: string, mode: ExamAttemptMode = 'section'): Promise<ExamAttempt | undefined> {
    const rows = await examService.listAttempts(paperId)
    return rows.find((row) => row.status === 'in-progress' && (row.mode ?? 'section') === mode)
  },

  /** 交卷：按当前作答生成成绩单快照并置为 submitted；成绩单不依赖套题文件后续变化。 */
  async submitAttempt(attempt: ExamAttempt, paper: ExamPaper, submittedAt: number): Promise<ExamAttempt> {
    const result: ExamResult = buildExamResult(paper, attempt, submittedAt)
    const submitted: ExamAttempt = toPlainAttempt({
      ...attempt,
      status: 'submitted',
      submittedAt,
      updatedAt: submittedAt,
      result,
    })
    await database.examAttempts.put(submitted)
    return submitted
  },

  /** 下一个待作答分项；已全部完成时返回 null。 */
  nextModuleOf(paper: ExamPaper, current: ExamModule): ExamModule | null {
    return nextModule(paper, current)
  },

  /** 全部作答记录（含各套题与重练卷），按提交时间倒序；错题本与趋势页共用一次查询。 */
  async listAllAttempts(): Promise<ExamAttempt[]> {
    const rows = await database.examAttempts.toArray()
    const timeOf = (attempt: ExamAttempt): number => attempt.result?.submittedAt ?? attempt.submittedAt ?? attempt.updatedAt
    return rows.sort((a, b) => timeOf(b) - timeOf(a))
  },

  /**
   * 分页读取作答记录（按开始时间倒序）：错题本首屏只加载一页，
   * 用户点「加载更早」再追加，避免一次把所有带逐题快照的记录读进内存。
   */
  async listAttemptsPage(offset = 0, limit = 60): Promise<{ items: ExamAttempt[]; hasMore: boolean }> {
    const rows = await database.examAttempts
      .orderBy('startedAt')
      .reverse()
      .offset(offset)
      .limit(limit + 1)
      .toArray()
    return { items: rows.slice(0, limit), hasMore: rows.length > limit }
  },

  /**
   * 最近若干次已交卷的普通模考（不含重练卷），按开始时间倒序取后过滤。
   * 首页只关心「最近一次 band」，不能为此把全部含逐题快照的记录读进内存。
   */
  async listRecentAttempts(limit = 20): Promise<ExamAttempt[]> {
    const rows = await database.examAttempts
      .orderBy('startedAt')
      .reverse()
      .filter((row) => row.status === 'submitted' && row.result !== undefined && row.origin !== 'drill')
      .limit(limit)
      .toArray()
    return rows.reverse()
  },

  /**
   * 为题组绑定/解绑本地音频（资料库 resourceFiles 的记录 ID）。
   * 只对导入套题生效：内置套题是打包的只读 JSON，改了无法持久化。
   */
  async bindAudio(paperId: string, partId: string, resourceId: string | null): Promise<ExamPaper> {
    const record = await database.examPapers.get(paperId)
    if (!record) throw new Error('只有导入的套题可以绑定本地音频（内置套题为只读示例）')
    let matched = false
    const sections = record.paper.sections.map((section) => ({
      ...section,
      parts: section.parts.map((part) => {
        if (part.id !== partId) return part
        matched = true
        if (!part.audio) throw new Error(`题组 ${partId} 没有听力原文，无法绑定音频`)
        const nextAudio: ExamAudio = {
          transcript: part.audio.transcript,
          ...(part.audio.file === undefined ? {} : { file: part.audio.file }),
          ...(resourceId === null ? {} : { resourceId }),
        }
        return { ...part, audio: nextAudio }
      }),
    }))
    if (!matched) throw new Error(`套题里找不到题组：${partId}`)
    const paper: ExamPaper = { ...record.paper, sections }
    await database.examPapers.put({ ...record, paper })
    return paper
  },

  /**
   * 由错题生成重练卷并落库（origin=drill，不进套题列表）。
   * 重练卷按导入时间保留最近 KEEP_DRILL_PAPERS 份（错题卷与慢题卷可以并存），
   * 更早的连同其作答记录一起清掉，避免列表与库无限膨胀。
   */
  async createDrillPaper(sourcePaperId: string, questionIds: string[], title: string): Promise<ExamPaper> {
    const source = await examService.loadPaper(sourcePaperId)
    const drill = buildDrillPaper(source, new Set(questionIds), {
      paperId: `drill-${crypto.randomUUID()}`,
      title,
    })
    if (!drill) throw new Error('没有可重练的错题')
    // 先落库再裁剪：若先裁剪，新卷会让总数超出保留份数 1 份。
    await database.examPapers.put({ paperId: drill.paperId, paper: drill, importedAt: Date.now(), origin: 'drill' })
    await examService.pruneDrills()
    return drill
  },

  /**
   * 由一次作答的「慢题」（超过官方节奏 2 倍，口径与成绩单时间分配一致）生成专项重练卷。
   * 与错题重练卷共用「保留最近 KEEP_DRILL_PAPERS 份」策略；慢题答对与否不限——慢本身就是要练的信号。
   */
  async createSlowDrillPaper(sourceAttemptId: string): Promise<ExamPaper> {
    const attempt = await database.examAttempts.get(sourceAttemptId)
    if (!attempt) throw new Error('找不到这份作答记录')
    if (attempt.answerMeta === undefined || Object.keys(attempt.answerMeta).length === 0) {
      throw new Error('该记录没有逐题时间数据，无法生成慢题卷')
    }
    const slowIds = slowQuestionIdsOf(attempt)
    if (slowIds.size === 0) throw new Error('这次作答没有超时题，不需要专项重练')
    return examService.createDrillPaper(attempt.paperId, [...slowIds], `慢题重练 · ${attempt.paperTitle}`)
  },

  /**
   * 为写作题绑定配图（本机图片文件，Blob 存 examAssets）。
   * 只对导入套题生效；每题只保留一张，重绑即替换旧图。
   */
  async bindImage(paperId: string, questionId: string, file: File): Promise<ExamPaper> {
    const record = await database.examPapers.get(paperId)
    if (!record) throw new Error('只有导入的套题可以绑定配图（内置套题为只读示例）')
    const supported = EXAM_IMAGE_MIME_TYPES.some((type) => type === file.type)
    if (!supported) throw new Error('配图只支持 PNG / JPEG / WebP / GIF')
    if (file.size > MAX_EXAM_IMAGE_BYTES) throw new Error('配图超过 8MB，请先压缩后再上传')
    const asset: ExamAsset = {
      id: `img-${crypto.randomUUID()}`,
      paperId,
      questionId,
      mimeType: file.type,
      sizeBytes: file.size,
      blob: file,
      importedAt: Date.now(),
    }
    const paper = mapQuestion(record.paper, questionId, (question) => ({ ...question, imageAssetId: asset.id }))
    const previous = await database.examAssets.where('[paperId+questionId]').equals([paperId, questionId]).first()
    await database.transaction('rw', [database.examPapers, database.examAssets], async () => {
      if (previous) await database.examAssets.delete(previous.id)
      await database.examAssets.put(asset)
      await database.examPapers.put({ ...record, paper })
    })
    return paper
  },

  /** 解绑写作题配图：删掉 Blob 并清空题目上的 assetId。 */
  async removeImage(paperId: string, questionId: string): Promise<ExamPaper> {
    const record = await database.examPapers.get(paperId)
    if (!record) throw new Error('只有导入的套题可以修改配图')
    const paper = mapQuestion(record.paper, questionId, (question) => ({ ...question, imageAssetId: undefined }))
    const asset = await database.examAssets.where('[paperId+questionId]').equals([paperId, questionId]).first()
    await database.transaction('rw', [database.examPapers, database.examAssets], async () => {
      if (asset) await database.examAssets.delete(asset.id)
      await database.examPapers.put({ ...record, paper })
    })
    return paper
  },

  /** 读取配图记录（含 Blob）；题目上只存 id，渲染时按需取。 */
  async getAsset(assetId: string): Promise<ExamAsset | undefined> {
    return database.examAssets.get(assetId)
  },

  /** 当前队列里的全部重练卷（最近生成在前），附已交卷次数与最近一次客观题正确率。 */
  async listDrills(): Promise<DrillListItem[]> {
    const drills = (await database.examPapers.filter((record) => record.origin === 'drill').toArray()).sort(
      (a, b) => b.importedAt - a.importedAt,
    )
    if (drills.length === 0) return []
    const attempts = await database.examAttempts.where('paperId').anyOf(drills.map((record) => record.paperId)).toArray()
    const attemptsByPaper = new Map<string, ExamAttempt[]>()
    for (const attempt of attempts) {
      const rows = attemptsByPaper.get(attempt.paperId) ?? []
      rows.push(attempt)
      attemptsByPaper.set(attempt.paperId, rows)
    }
    return drills.map((record) => {
      const rows = attemptsByPaper.get(record.paperId) ?? []
      const submitted = rows
        .filter((attempt) => attempt.status === 'submitted' && attempt.result !== undefined)
        .sort((a, b) => {
          const left = a.result?.submittedAt ?? a.submittedAt ?? a.updatedAt
          const right = b.result?.submittedAt ?? b.submittedAt ?? b.updatedAt
          return right - left
        })
      const latest = submitted[0]
      const lastAccuracy = latest?.result && latest.result.objectiveTotal > 0
        ? Math.round((latest.result.objectiveCorrect / latest.result.objectiveTotal) * 100)
        : null
      return {
        ...record,
        hasAttempt: rows.length > 0,
        attemptCount: submitted.length,
        lastAccuracy,
        recentAttempts: submitted.slice(0, 5).map((attempt) => ({
          id: attempt.id,
          submittedAt: attempt.result?.submittedAt ?? attempt.submittedAt ?? attempt.updatedAt,
          accuracy: attempt.result && attempt.result.objectiveTotal > 0
            ? Math.round((attempt.result.objectiveCorrect / attempt.result.objectiveTotal) * 100)
            : null,
        })),
      }
    })
  },

  /** 删除单份重练卷及其作答记录；返回是否删除（不存在则 false）。 */
  async removeDrill(paperId: string): Promise<boolean> {
    const record = await database.examPapers.get(paperId)
    if (!record || record.origin !== 'drill') return false
    const attempts = await database.examAttempts.where('paperId').equals(paperId).toArray()
    const assets = await database.examAssets.where('paperId').equals(paperId).toArray()
    await database.transaction(
      'rw',
      [database.examPapers, database.examAttempts, database.examAssets],
      async () => {
        await database.examAttempts.bulkDelete(attempts.map((attempt) => attempt.id))
        await database.examAssets.bulkDelete(assets.map((asset) => asset.id))
        await database.examPapers.delete(paperId)
      },
    )
    return true
  },

  /**
   * 重练卷保留策略：按导入时间倒序保留最近 KEEP_DRILL_PAPERS 份，
   * 其余连同作答与配图一并删除；返回删除的套题数。
   */
  async pruneDrills(keep: number = KEEP_DRILL_PAPERS): Promise<number> {
    const drills = await database.examPapers.filter((record) => record.origin === 'drill').toArray()
    const excess = drills.sort((a, b) => b.importedAt - a.importedAt).slice(keep)
    if (excess.length === 0) return 0
    const ids = excess.map((record) => record.paperId)
    const attempts = await database.examAttempts.where('paperId').anyOf(ids).toArray()
    const assets = await database.examAssets.where('paperId').anyOf(ids).toArray()
    await database.transaction(
      'rw',
      [database.examPapers, database.examAttempts, database.examAssets],
      async () => {
        await database.examAttempts.bulkDelete(attempts.map((attempt) => attempt.id))
        await database.examAssets.bulkDelete(assets.map((asset) => asset.id))
        await database.examPapers.bulkDelete(ids)
      },
    )
    return excess.length
  },

  /** 分项顺序，供界面渲染答题卡与结束页判断“最后一个分项”。 */
  moduleOrder(): ExamModule[] {
    return [...EXAM_MODULE_ORDER]
  },
}
