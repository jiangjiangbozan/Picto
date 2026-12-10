// 自制替换组表格解析（纯函数）：「一行一替换组」的 Excel/CSV 转 SynonymCustomGroup 输入。
// 列（顺序任意，表头支持中英文别名）：目标表达 / 正确替换 / 干扰项1 干扰项2 干扰项3 / 中文释义 / 例句。
// 校验复用 validateOneSynonymGroup 单条口径；逐行失败不中断整批，错误原因带回给预览页。
import { validateOneSynonymGroup } from '@/packs/synonyms/parse'
import type { SynonymCustomGroup } from '@/models/synonym'

/** 表头别名表：key 为标准字段名，value 为可识别的表头（小写匹配）。 */
const HEADER_ALIASES: Record<string, string[]> = {
  prompt: ['目标表达', 'target', 'prompt', '原词'],
  answer: ['正确替换', 'answer', '替换', '同义替换'],
  distractor1: ['干扰项1', '干扰项 1', 'distractor1', '干扰1'],
  distractor2: ['干扰项2', '干扰项 2', 'distractor2', '干扰2'],
  distractor3: ['干扰项3', '干扰项 3', 'distractor3', '干扰3'],
  meaningZh: ['中文释义', 'meaning', '释义', 'meaningzh'],
  sentence: ['例句', 'sentence', '例句（含___）'],
}

export interface SynonymSheetRow {
  /** 原表行号（1 起，不含表头），预览与报错定位用。 */
  row: number
  prompt: string
  answer: string
  distractors: [string, string, string]
  meaningZh: string
  sentence: string
}

export interface SynonymSheetOutcome {
  parsed: SynonymSheetRow[]
  skipped: Array<{ row: number; reason: string }>
}

/** 模板表头：与 HEADER_ALIASES 的首个中文别名保持一致，下载后可直接被解析。 */
export const SYNONYM_SHEET_HEADERS: string[] = [
  '目标表达',
  '正确替换',
  '干扰项1',
  '干扰项2',
  '干扰项3',
  '中文释义',
  '例句',
]

/** 模板示例行：下载后直接可导入，用户按同样格式替换即可。 */
export const SYNONYM_SHEET_SAMPLE: string[] = [
  'significant',
  'considerable',
  'minor',
  'slight',
  'trivial',
  '重要的',
  'a ___ improvement in air quality.',
]

/** 模板「填写说明」sheet 的逐列说明。 */
export const SYNONYM_SHEET_GUIDE: Array<[string, string]> = [
  ['目标表达', '必填；题干里要替换的词或短语，如 significant'],
  ['正确替换', '必填；语义等价的替换，如 considerable'],
  ['干扰项1', '必填；同话题但不等价的选项'],
  ['干扰项2', '必填；同话题但不等价的选项'],
  ['干扰项3', '必填；同话题但不等价的选项'],
  ['中文释义', '必填；目标表达的中文释义'],
  ['例句', '必填；原创例句，目标表达位置写 ___（三个下划线）'],
  ['填写方式', '一行一组；空行自动跳过；格式错误的行会在预览中显示行号与原因'],
]

/** 标准字段 → 面向用户的列名（缺失列提示用中文名，与填写说明一致）。 */
const FIELD_LABELS: Record<string, string> = {
  prompt: '目标表达',
  answer: '正确替换',
  distractor1: '干扰项1',
  distractor2: '干扰项2',
  distractor3: '干扰项3',
  meaningZh: '中文释义',
  sentence: '例句',
}

function pickHeader(headers: string[], standard: string): string | undefined {
  const aliases = HEADER_ALIASES[standard] ?? []
  return headers.find((header) => aliases.includes(header.trim().toLowerCase()))
}

/** 把「对象数组（sheet_to_json 输出）」解析成可用行 + 跳过原因；不落库，预览确认后由调用方写库。 */
export function parseSynonymSheet(input: Array<Record<string, unknown>>): SynonymSheetOutcome {
  const parsed: SynonymSheetRow[] = []
  const skipped: Array<{ row: number; reason: string }> = []
  if (input.length === 0) return { parsed, skipped: [{ row: 1, reason: '表格没有任何数据行' }] }
  const headers = Object.keys(input[0] ?? {})
  const columns = Object.keys(HEADER_ALIASES).map((standard) => ({ standard, header: pickHeader(headers, standard) }))
  const missing = columns.filter((column) => column.header === undefined).map((column) => FIELD_LABELS[column.standard] ?? column.standard)
  if (missing.length > 0) {
    return { parsed, skipped: [{ row: 1, reason: `缺少必填列（别名不限大小写）：${missing.join('、')}` }] }
  }

  input.forEach((raw, index) => {
    const rowNumber = index + 2 // 表头占第 1 行
    const record: Record<string, string> = {}
    let allEmpty = true
    for (const column of columns) {
      const value = raw[column.header ?? '']
      const text = typeof value === 'string' ? value.trim() : value === undefined || value === null ? '' : String(value).trim()
      record[column.standard] = text
      if (text.length > 0) allEmpty = false
    }
    if (allEmpty) return // 空行静默跳过，不算错误
    try {
      const validated = validateOneSynonymGroup(
        {
          prompt: record.prompt,
          answer: record.answer,
          distractors: [record.distractor1 ?? '', record.distractor2 ?? '', record.distractor3 ?? ''],
          meaningZh: record.meaningZh,
          sentence: record.sentence,
        },
        `第 ${rowNumber} 行`,
      )
      parsed.push({ row: rowNumber, ...validated })
    } catch (error: unknown) {
      skipped.push({ row: rowNumber, reason: error instanceof Error ? error.message : '格式错误' })
    }
  })
  return { parsed, skipped }
}

/** 解析结果转落库输入（id/createdAt 由 addCustom 生成）。 */
export function toCustomInputs(rows: SynonymSheetRow[]): Array<Omit<SynonymCustomGroup, 'id' | 'createdAt'>> {
  return rows.map((row) => ({
    prompt: row.prompt,
    answer: row.answer,
    distractors: row.distractors,
    meaningZh: row.meaningZh,
    sentence: row.sentence,
  }))
}
