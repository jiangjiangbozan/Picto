// 词书导入编排：文件读取 →（xlsx / pdfjs 动态加载）→ 行解析 → 词条解析结果。
// xlsx 与 pdfjs-dist 按需动态 import：只有用户真正导入词汇文件时才加载这两个库，
// 不进入主包（构建产物分包）；本模块负责把「文件字节」变成 parseExcelRows / parsePdfText 可消费的行数据。
import type { VocabParseResult } from '@/models/vocab-book'
import { parseExcelRows, parsePdfText, validateParseResult } from '@/core/vocabParse'

export type VocabFileKind = 'excel' | 'pdf'

export interface VocabFileParseOutcome {
  kind: VocabFileKind
  /** Excel 时为 sheet 名列表（解析合并了全部 sheet，供预览展示来源）。 */
  sheetNames?: string[]
  result: VocabParseResult
}

/** 按扩展名识别词汇文件类型；不支持时抛错。 */
export function detectVocabFileKind(fileName: string): VocabFileKind {
  const lower = fileName.toLowerCase()
  if (lower.endsWith('.xls') || lower.endsWith('.xlsx')) return 'excel'
  if (lower.endsWith('.pdf')) return 'pdf'
  throw new Error(`不支持的词汇文件类型：${fileName}（支持 .xls / .xlsx / .pdf）`)
}

/** Excel（.xls/.xlsx）→ 行数组；合并全部 sheet，行序按 sheet 顺序。 */
export async function parseExcelFile(data: ArrayBuffer): Promise<{ sheetNames: string[]; rows: unknown[][] }> {
  const XLSX = await import('xlsx')
  const workbook = XLSX.read(new Uint8Array(data), { type: 'array' })
  const rows: unknown[][] = []
  for (const sheetName of workbook.SheetNames) {
    const sheet = workbook.Sheets[sheetName]
    if (!sheet) continue
    // header:1 → 二维数组（含表头行），raw:true → 保留原始值（序号列是数字）。
    const sheetRows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: true })
    rows.push(...sheetRows)
  }
  return { sheetNames: [...workbook.SheetNames], rows }
}

/** PDF → 文本行（文本层提取；扫描版 PDF 无文本层会得到空结果，由上层明确提示）。 */
export async function parsePdfFile(data: ArrayBuffer): Promise<{ lines: string[]; pageCount: number }> {
  const pdfjs = await import('pdfjs-dist')
  const workerModule = await import('pdfjs-dist/build/pdf.worker.min.mjs?url')
  pdfjs.GlobalWorkerOptions.workerSrc = workerModule.default

  const doc = await pdfjs.getDocument({ data: new Uint8Array(data) }).promise
  const lines: string[] = []
  for (let pageNo = 1; pageNo <= doc.numPages; pageNo += 1) {
    const page = await doc.getPage(pageNo)
    const content = await page.getTextContent()
    // 按条目 y 坐标分组还原视觉行（PDF 文本流无换行概念）。
    const items = content.items
      .filter((item): item is Extract<typeof item, { str: string; transform: number[] }> => 'str' in item && 'transform' in item)
      .map((item) => ({ str: item.str, y: Math.round(item.transform[5] ?? 0) }))
    let currentY: number | null = null
    let currentLine = ''
    for (const item of items) {
      if (currentY !== null && Math.abs(item.y - currentY) > 2) {
        if (currentLine.trim() !== '') lines.push(currentLine.trim())
        currentLine = ''
      }
      currentY = item.y
      currentLine += item.str
    }
    if (currentLine.trim() !== '') lines.push(currentLine.trim())
  }
  return { lines, pageCount: doc.numPages }
}

/** 单个词汇文件完整解析：读取字节 → 分库解析 → 词条行解析 → 整体校验。 */
export async function parseVocabFile(file: File): Promise<VocabFileParseOutcome> {
  const kind = detectVocabFileKind(file.name)
  const data = await file.arrayBuffer()

  if (kind === 'excel') {
    const { sheetNames, rows } = await parseExcelFile(data)
    const result = parseExcelRows(rows)
    return { kind, sheetNames, result }
  }

  const { lines, pageCount } = await parsePdfFile(data)
  const text = lines.join('\n')
  const result = parsePdfText(text)
  if (pageCount > 0 && lines.length === 0) {
    result.skipped.unshift({
      text: `${file.name}（${pageCount} 页）`,
      reason: '该 PDF 没有可提取的文本层（多为扫描版），无法自动解析；请改用 Excel 版词汇表',
    })
  }
  return { kind, result }
}

/** 解析 + 校验一步到位（校验失败抛错，由导入对话框展示）。 */
export async function parseAndValidateVocabFile(file: File): Promise<VocabFileParseOutcome> {
  const outcome = await parseVocabFile(file)
  const check = validateParseResult(outcome.result)
  if (!check.ok) throw new Error(check.message ?? '解析失败')
  return outcome
}
