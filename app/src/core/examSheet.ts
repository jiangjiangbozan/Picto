// 题库表格（Excel / CSV）到套题结构的转换：一行一题，按「分项 → 文章 → 题组」自动分组。
// 表格是人工整理题库的低门槛入口：题号可留空（按行序自动编号），分项与题型支持中英文别名，
// 套题级字段只在首行填写，后续行留空即沿用上一行。
// 这里只负责组装，最终边界校验仍交给 packs/exam/parse.ts，保证所有导入来源同一套口径。
import type {
  ExamAudio,
  ExamModule,
  ExamPaper,
  ExamPart,
  ExamPassage,
  ExamQuestion,
  ExamQuestionKind,
  ExamSection,
} from '@/models/exam'

/** 表格里可识别的列。列顺序任意，按表头名匹配。 */
const FIELDS = [
  'paperTitle',
  'paperId',
  'module',
  'passageId',
  'passageTitle',
  'passageText',
  'partId',
  'partTitle',
  'instruction',
  'partOptions',
  'number',
  'kind',
  'prompt',
  'options',
  'answer',
  'explanation',
  'minWords',
  'bullets',
  'audioTranscript',
  'durationMinutes',
  'copyright',
] as const

type Field = (typeof FIELDS)[number]

/** 表头别名：中文、英文、驼峰与下划线写法都能识别。 */
const HEADER_ALIASES: Record<Field, string[]> = {
  paperTitle: ['paperTitle', '套题标题', '套题名', '套题', '试卷标题'],
  paperId: ['paperId', '套题ID', '套题编号'],
  module: ['module', '分项', '科目', '模块'],
  passageId: ['passageId', '文章ID', '文章编号'],
  passageTitle: ['passageTitle', '文章标题', '文章名'],
  passageText: ['passageText', '文章正文', '正文', '文章内容', '原文'],
  partId: ['partId', '题组ID', '题组编号'],
  partTitle: ['partTitle', '题组标题', '题组名'],
  instruction: ['instruction', '题组说明', '作答要求', '题目说明'],
  partOptions: ['partOptions', '题组选项', '共享选项', '公共选项'],
  number: ['number', '题号', '序号'],
  kind: ['kind', 'type', '题型', '题目类型'],
  prompt: ['prompt', '题干', '题目', '题目内容'],
  options: ['options', '选项', '候选选项'],
  answer: ['answer', '答案', '标准答案', '参考答案'],
  explanation: ['explanation', '解析', '题目解析'],
  minWords: ['minWords', '最低字数', '字数要求'],
  bullets: ['bullets', '要点', '提示要点'],
  audioTranscript: ['audioTranscript', 'transcript', '听力原文', '音频原文'],
  durationMinutes: ['durationMinutes', '限时分钟', '时长分钟', '分项时长'],
  copyright: ['copyright', '版权', '来源说明'],
}

const MODULE_ALIASES: Record<string, ExamModule> = {
  listening: 'listening',
  listen: 'listening',
  听力: 'listening',
  reading: 'reading',
  read: 'reading',
  阅读: 'reading',
  writing: 'writing',
  write: 'writing',
  写作: 'writing',
  speaking: 'speaking',
  speak: 'speaking',
  口语: 'speaking',
}

const KIND_ALIASES: Record<string, ExamQuestionKind> = {
  'single-choice': 'single-choice',
  singlechoice: 'single-choice',
  choice: 'single-choice',
  单选: 'single-choice',
  选择题: 'single-choice',
  'fill-blank': 'fill-blank',
  fillblank: 'fill-blank',
  fill: 'fill-blank',
  blank: 'fill-blank',
  填空: 'fill-blank',
  填空题: 'fill-blank',
  'true-false-not-given': 'true-false-not-given',
  truefalsenotgiven: 'true-false-not-given',
  tfng: 'true-false-not-given',
  判断: 'true-false-not-given',
  判断题: 'true-false-not-given',
  'yes-no-not-given': 'yes-no-not-given',
  yesnonotgiven: 'yes-no-not-given',
  ynng: 'yes-no-not-given',
  是非: 'yes-no-not-given',
  是非题: 'yes-no-not-given',
  matching: 'matching',
  match: 'matching',
  匹配: 'matching',
  匹配题: 'matching',
  essay: 'essay',
  写作: 'essay',
  写作题: 'essay',
  作文: 'essay',
  speaking: 'speaking',
  口语: 'speaking',
  口语题: 'speaking',
}

/** 分项留空时的默认限时（分钟），与正式考试一致。 */
const DEFAULT_MINUTES: Record<ExamModule, number> = {
  listening: 30,
  reading: 60,
  writing: 60,
  speaking: 14,
}

const DEFAULT_SECTION_TITLE: Record<ExamModule, string> = {
  listening: 'Listening',
  reading: 'Reading',
  writing: 'Writing',
  speaking: 'Speaking',
}

export interface ExamSheetStats {
  sections: number
  passages: number
  parts: number
  questions: number
  modules: ExamModule[]
}

export interface ExamSheetResult {
  paper: ExamPaper
  stats: ExamSheetStats
  /** 不阻断导入、但值得提醒的问题（如阅读题组没挂文章）。 */
  warnings: string[]
}

export interface ExamSheetOptions {
  /** 生成缺省 paperId 用，保证同一份表格重复导入不会撞上历史记录。 */
  now?: number
}

interface DraftPart {
  id: string
  title: string
  instruction: string
  options?: string[]
  passageId?: string
  audio?: ExamAudio
  questions: ExamQuestion[]
}

interface DraftSection {
  module: ExamModule
  title: string
  durationSeconds: number
  passages: Map<string, ExamPassage>
  parts: Map<string, DraftPart>
  /** 分项内自动编号的下一个题号。 */
  nextNumber: number
}

/** 去掉空白、下划线、连字符与括号，让「Passage ID」「passage_id」落到同一个键。 */
function normalizeKey(value: unknown): string {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/[\s_\-()[\]（）【】]/g, '')
}

function toText(value: unknown): string {
  if (value === undefined || value === null) return ''
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : ''
  return String(value).trim()
}

/** 多值单元格：用竖线或换行分隔，兼容中英文竖线。 */
function splitList(value: string): string[] {
  return value
    .split(/[|｜\n]/)
    .map((item) => item.trim())
    .filter((item) => item.length > 0)
}

function resolveModule(value: string, line: number): ExamModule {
  const module = MODULE_ALIASES[normalizeKey(value)]
  if (!module) {
    throw new Error(
      `第 ${line} 行：分项「${value}」无法识别，请填 listening / reading / writing / speaking 或 听力 / 阅读 / 写作 / 口语`,
    )
  }
  return module
}

function resolveJudgement(value: string, kind: ExamQuestionKind): string | null {
  const key = value.trim().toUpperCase().replace(/\s+/g, ' ')
  if (kind === 'true-false-not-given') {
    if (key === 'T' || key === 'TRUE') return 'TRUE'
    if (key === 'F' || key === 'FALSE') return 'FALSE'
    if (key === 'NG' || key === 'N' || key === 'NOT GIVEN') return 'NOT GIVEN'
    return null
  }
  if (kind === 'yes-no-not-given') {
    if (key === 'Y' || key === 'YES') return 'YES'
    if (key === 'N' || key === 'NO') return 'NO'
    if (key === 'NG' || key === 'NOT GIVEN') return 'NOT GIVEN'
    return null
  }
  return null
}

/**
 * 推断题型：显式填写优先；没填时按「有单题选项 → 单选」「题组有共享选项 → 匹配」「其余 → 填空」兜底。
 * 判断类的三种答案写法（T/TRUE、NG/NOT GIVEN）也能反推出来。
 */
function inferKind(answer: string[], hasOptions: boolean, hasPartOptions: boolean): ExamQuestionKind {
  const head = answer[0]?.trim().toUpperCase() ?? ''
  if (head === 'TRUE' || head === 'FALSE' || head === 'T' || head === 'F') return 'true-false-not-given'
  if (head === 'YES' || head === 'NO' || head === 'Y') return 'yes-no-not-given'
  if (head === 'NOT GIVEN' || head === 'NG') return 'true-false-not-given'
  if (hasOptions) return 'single-choice'
  if (hasPartOptions) return 'matching'
  return 'fill-blank'
}

function resolveKind(value: string, answer: string[], hasOptions: boolean, hasPartOptions: boolean, line: number): ExamQuestionKind {
  if (value.length === 0) return inferKind(answer, hasOptions, hasPartOptions)
  const kind = KIND_ALIASES[normalizeKey(value)]
  if (!kind) {
    throw new Error(
      `第 ${line} 行：题型「${value}」无法识别，请填 single-choice / fill-blank / true-false-not-given / yes-no-not-given / matching / essay / speaking（或对应中文）`,
    )
  }
  return kind
}

function resolveColumns(header: unknown[]): Map<Field, number> {
  const lookup = new Map<string, Field>()
  for (const field of FIELDS) {
    for (const alias of HEADER_ALIASES[field]) {
      const key = normalizeKey(alias)
      if (!lookup.has(key)) lookup.set(key, field)
    }
  }
  const columns = new Map<Field, number>()
  header.forEach((cell, index) => {
    const key = normalizeKey(cell)
    if (key.length === 0) return
    const field = lookup.get(key)
    if (field && !columns.has(field)) columns.set(field, index)
  })
  return columns
}

/**
 * 把表格行转换成套题。
 * 第一行是表头，之后每行一道题；空行与以 # 开头的注释行会被跳过。
 */
export function parseExamSheet(rows: unknown[][], options: ExamSheetOptions = {}): ExamSheetResult {
  const warnings: string[] = []
  const headerIndex = rows.findIndex((row) => row.some((cell) => toText(cell).length > 0))
  if (headerIndex < 0) throw new Error('表格是空的：第一行需要是表头')

  const columns = resolveColumns(rows[headerIndex] ?? [])
  if (!columns.has('module')) throw new Error('缺少「分项」列：表头需要至少包含 分项 与 题干')
  if (!columns.has('prompt')) throw new Error('缺少「题干」列：表头需要至少包含 分项 与 题干')

  const sections = new Map<ExamModule, DraftSection>()
  const now = options.now ?? Date.now()

  let paperTitle = ''
  let paperId = ''
  let copyright = ''
  const sectionMinutes = new Map<ExamModule, number>()
  let lastModule: ExamModule | null = null
  let lastPassageId = ''
  let lastPassageKey = ''
  /** 当前正在追加题目的题组 id；换题组或换分项时更新。 */
  let activePartId = ''

  const cell = (row: unknown[], field: Field): string => {
    const index = columns.get(field)
    if (index === undefined) return ''
    return toText(row[index])
  }

  for (let index = headerIndex + 1; index < rows.length; index += 1) {
    const row = rows[index] ?? []
    const line = index + 1
    const prompt = cell(row, 'prompt')
    const moduleText = cell(row, 'module')
    // 整行都是空白或注释，跳过；题干为空的行也跳过，避免把排版空行当成错题。
    if (row.every((item) => toText(item).length === 0)) continue
    if (prompt.startsWith('#')) continue
    if (prompt.length === 0 && moduleText.length === 0) continue

    if (paperTitle.length === 0) paperTitle = cell(row, 'paperTitle')
    if (paperId.length === 0) paperId = cell(row, 'paperId')
    if (copyright.length === 0) copyright = cell(row, 'copyright')

    // 分项：留空沿用上一行，跨分项时重置文章与题组的沿用状态。
    const module: ExamModule | null = moduleText.length > 0 ? resolveModule(moduleText, line) : lastModule
    if (!module) throw new Error(`第 ${line} 行：请填写分项（listening / reading / writing / speaking）`)
    if (module !== lastModule) {
      lastModule = module
      lastPassageId = ''
      lastPassageKey = ''
      activePartId = ''
    }

    // 时长按分项各记一次：听力 30 分钟、阅读 60 分钟这类差异不会被一行覆盖。
    if (!sectionMinutes.has(module)) {
      const raw = cell(row, 'durationMinutes')
      if (raw.length > 0) {
        const parsed = Number(raw)
        if (!Number.isFinite(parsed) || parsed <= 0) throw new Error(`第 ${line} 行：分项时长「${raw}」应为正数分钟`)
        sectionMinutes.set(module, parsed)
      }
    }

    if (prompt.length === 0) throw new Error(`第 ${line} 行：题干不能为空`)

    const section = ensureSection(sections, module, sectionMinutes.get(module))

    // 文章：填了新 id 就新建/复用；留空沿用上一篇。
    const passageIdText = cell(row, 'passageId')
    const passageKey = passageIdText.length > 0 ? `${module}::${passageIdText}` : lastPassageKey
    if (passageIdText.length > 0 && passageKey !== lastPassageKey) {
      const existing = section.passages.get(passageIdText)
      const passageTitle = cell(row, 'passageTitle')
      const passageText = cell(row, 'passageText')
      if (existing) {
        if (passageText.length > 0) {
          // 同一文章被重复填写正文：以首次为准，避免后行覆盖成半段。
          warnings.push(`第 ${line} 行：文章 ${passageIdText} 的正文重复填写，已忽略`)
        }
      } else {
        const paragraphs = splitList(passageText)
        // 只有阅读需要正文；听力/写作/口语的「文章」只是题组的载体，缺正文属正常。
        if (paragraphs.length === 0 && module === 'reading') {
          warnings.push(`第 ${line} 行：文章 ${passageIdText} 没有正文，阅读页将只显示题目`)
        }
        section.passages.set(passageIdText, {
          id: passageIdText,
          title: passageTitle.length > 0 ? passageTitle : passageIdText,
          paragraphs: paragraphs.length > 0 ? paragraphs : ['（本文正文待补充）'],
        })
      }
      lastPassageId = passageIdText
      lastPassageKey = passageKey
    }

    // 题组：填了新 id 就新建/复用；留空沿用当前题组，整个分项都没填 id 时归入一个默认题组。
    const partIdText = cell(row, 'partId')
    const partOptions = splitList(cell(row, 'partOptions'))
    const transcript = cell(row, 'audioTranscript')
    let part: DraftPart | undefined
    if (partIdText.length > 0) {
      const existing = section.parts.get(partIdText)
      if (existing) {
        part = existing
        if (partIdText !== activePartId) {
          warnings.push(`第 ${line} 行：题组 ${partIdText} 的行不连续，已按出现顺序追加题目`)
        }
      } else {
        part = createPart(
          section,
          module,
          partIdText,
          cell(row, 'partTitle'),
          cell(row, 'instruction'),
          lastPassageId,
          partOptions,
          transcript,
        )
        section.parts.set(partIdText, part)
      }
      activePartId = partIdText
    } else if (activePartId.length > 0) {
      part = section.parts.get(activePartId)
    }
    if (!part) {
      const implicitId = `${module}-part-1`
      part = section.parts.get(implicitId)
      if (!part) {
        part = createPart(
          section,
          module,
          implicitId,
          cell(row, 'partTitle'),
          cell(row, 'instruction'),
          lastPassageId,
          partOptions,
          transcript,
        )
        section.parts.set(implicitId, part)
      }
      activePartId = implicitId
    }

    // 题目
    const numberText = cell(row, 'number')
    let number: number
    if (numberText.length > 0) {
      const parsed = Number(numberText)
      if (!Number.isInteger(parsed) || parsed <= 0) {
        throw new Error(`第 ${line} 行：题号「${numberText}」应为正整数，也可以整列留空自动编号`)
      }
      number = parsed
    } else {
      number = section.nextNumber
    }
    section.nextNumber = Math.max(section.nextNumber + 1, number + 1)

    const rawAnswer = splitList(cell(row, 'answer'))
    const questionOptions = splitList(cell(row, 'options'))
    const kind = resolveKind(cell(row, 'kind'), rawAnswer, questionOptions.length > 0, partOptions.length > 0, line)

    let answer: string[]
    if (kind === 'true-false-not-given' || kind === 'yes-no-not-given') {
      const normalized = rawAnswer.map((item) => resolveJudgement(item, kind)).filter((item): item is string => item !== null)
      if (rawAnswer.length > 0 && normalized.length === 0) {
        throw new Error(`第 ${line} 行：判断题答案「${rawAnswer.join('|')}」应为 TRUE / FALSE / NOT GIVEN 或 YES / NO / NOT GIVEN`)
      }
      answer = normalized
    } else {
      answer = rawAnswer
    }

    const minWordsText = cell(row, 'minWords')
    let minWords: number | undefined
    if (minWordsText.length > 0) {
      const parsed = Number(minWordsText)
      if (!Number.isInteger(parsed) || parsed <= 0) throw new Error(`第 ${line} 行：最低字数「${minWordsText}」应为正整数`)
      minWords = parsed
    }

    const bullets = splitList(cell(row, 'bullets'))
    const explanation = cell(row, 'explanation')

    const question: ExamQuestion = {
      id: `q-${module}-${number}`,
      number,
      kind,
      prompt,
      ...(questionOptions.length > 0 ? { options: questionOptions } : {}),
      ...(answer.length > 0 ? { answer } : {}),
      ...(minWords !== undefined ? { minWords } : {}),
      ...(bullets.length > 0 ? { bullets } : {}),
      ...(explanation.length > 0 ? { explanation } : {}),
    }

    part.questions.push(question)
  }

  if (sections.size === 0) throw new Error('表格里没有有效题目行（除表头外至少需要一行）')

  const paper: ExamPaper = {
    paperId: paperId.length > 0 ? paperId : `imported-${now}`,
    version: 1,
    title: paperTitle.length > 0 ? paperTitle : `导入题库 ${new Date(now).toLocaleDateString('zh-CN')}`,
    subtitle: `本地导入 · ${sections.size} 个分项`,
    copyright: copyright.length > 0 ? copyright : '用户自行导入，仅本机存储，不随仓库分发。',
    sections: [...sections.values()].map<ExamSection>((draft) => ({
      id: `${draft.module}-section`,
      module: draft.module,
      title: draft.title,
      durationSeconds: draft.durationSeconds,
      passages: [...draft.passages.values()].map<ExamPassage>((passage) => ({ ...passage })),
      parts: [...draft.parts.values()].map<ExamPart>((part) => ({ ...part, questions: [...part.questions] })),
    })),
  }

  // 阅读题组没挂文章是可运行的，但阅读体验会变成纯题干，值得提示。
  for (const section of paper.sections) {
    for (const part of section.parts) {
      if (section.module === 'reading' && !part.passageId) {
        warnings.push(`阅读题组「${part.title}」没有引用文章，作答页不会显示原文`)
      }
      if (section.module === 'listening' && !part.audio) {
        warnings.push(`听力题组「${part.title}」没有听力原文，浏览器将无法朗读音频`)
      }
    }
  }

  const stats: ExamSheetStats = {
    sections: paper.sections.length,
    passages: paper.sections.reduce((sum, section) => sum + section.passages.length, 0),
    parts: paper.sections.reduce((sum, section) => sum + section.parts.length, 0),
    questions: paper.sections.reduce(
      (sum, section) => sum + section.parts.reduce((acc, part) => acc + part.questions.length, 0),
      0,
    ),
    modules: paper.sections.map((section) => section.module),
  }

  return { paper, stats, warnings }
}

/** 分项按模块唯一；时长优先用表格里的值，否则按正式考试默认值。 */
function ensureSection(sections: Map<ExamModule, DraftSection>, module: ExamModule, minutes: number | undefined): DraftSection {
  const existing = sections.get(module)
  if (existing) return existing
  const section: DraftSection = {
    module,
    title: DEFAULT_SECTION_TITLE[module],
    durationSeconds: Math.round((minutes ?? DEFAULT_MINUTES[module]) * 60),
    passages: new Map(),
    parts: new Map(),
    nextNumber: 1,
  }
  sections.set(module, section)
  return section
}

/** 新建题组：标题与说明留空时给可读的默认值，听力题组顺带挂上原文。 */
function createPart(
  section: DraftSection,
  module: ExamModule,
  id: string,
  title: string,
  instruction: string,
  passageId: string,
  partOptions: string[],
  transcript: string,
): DraftPart {
  const implicit = id === `${module}-part-1`
  return {
    id,
    title: title.length > 0 ? title : implicit ? DEFAULT_SECTION_TITLE[module] : `Questions ${section.nextNumber}`,
    instruction: instruction.length > 0 ? instruction : '完成下列题目。',
    ...(partOptions.length > 0 ? { options: partOptions } : {}),
    ...(module === 'listening' && transcript.length > 0 ? { audio: { transcript } } : {}),
    ...(passageId.length > 0 ? { passageId } : {}),
    questions: [],
  }
}

/** 模板表头，顺序即模板列序；下载模板与导入解析共用同一份定义。 */
export const EXAM_SHEET_HEADERS: { field: Field; label: string; hint: string }[] = [
  { field: 'paperTitle', label: '套题标题', hint: '整份套题的名称，只在首行填' },
  { field: 'paperId', label: '套题ID', hint: '小写字母/数字/连字符，留空自动生成' },
  { field: 'module', label: '分项', hint: 'reading / listening / writing / speaking' },
  { field: 'passageId', label: '文章ID', hint: '同一篇文章的题目填同一个 id' },
  { field: 'passageTitle', label: '文章标题', hint: '文章首次出现时填' },
  { field: 'passageText', label: '文章正文', hint: '段落之间用 | 分隔，只在文章首次出现时填' },
  { field: 'partId', label: '题组ID', hint: '同一题组填同一个 id，换题组换 id' },
  { field: 'partTitle', label: '题组标题', hint: '如 Questions 1-6' },
  { field: 'instruction', label: '题组说明', hint: '如 Complete the notes below.' },
  { field: 'partOptions', label: '题组选项', hint: '匹配题共享选项，用 | 分隔' },
  { field: 'number', label: '题号', hint: '留空按行序自动编号' },
  { field: 'kind', label: '题型', hint: '单选/填空/判断/是非/匹配/写作/口语' },
  { field: 'prompt', label: '题干', hint: '必填，填空题用 ______ 表示空位' },
  { field: 'options', label: '选项', hint: '单题选项，用 | 分隔' },
  { field: 'answer', label: '答案', hint: '多解用 | 分隔，写作/口语留空' },
  { field: 'explanation', label: '解析', hint: '可选，逐题回顾时显示' },
  { field: 'minWords', label: '最低字数', hint: '仅写作题' },
  { field: 'bullets', label: '要点', hint: '仅写作/口语，用 | 分隔' },
  { field: 'audioTranscript', label: '听力原文', hint: '仅听力，题组首行填' },
  { field: 'durationMinutes', label: '限时分钟', hint: '留空按正式考试默认值' },
  { field: 'copyright', label: '版权说明', hint: '只在首行填' },
]

/** 模板示例行：一篇文章两道题，演示分组与自动编号。 */
export const EXAM_SHEET_SAMPLE: string[][] = [
  [
    '示例套题：城市与河流',
    'sheet-demo',
    '阅读',
    'p1',
    'The River Town',
    '十九世纪，这座小镇因河运而兴。|铁路通车后，码头逐渐荒废。',
    'p1-q1',
    'Questions 1-2',
    'Choose the correct letter, A, B or C.',
    '',
    '',
    '单选',
    'Why did the town grow in the nineteenth century?',
    'A. It built a railway.|B. It depended on river trade.|C. It attracted tourists.',
    'B',
    '第二段提到铁路通车后码头才荒废，说明此前依赖河运。',
    '',
    '',
    '',
    '',
    '自编示例，可自由修改',
  ],
  [
    '',
    '',
    '阅读',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    '填空',
    'After the railway opened, the ______ fell into disuse.',
    '',
    'docks',
    '',
    '',
    '',
    '',
    '',
    '',
  ],
]
