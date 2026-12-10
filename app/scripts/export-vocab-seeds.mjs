// 词书种子导出脚本（开发者工具，Node 端运行）：
// 读取用户本地词汇 Excel（.xls），解析为应用可自动导入的种子 JSON。
// 产物写入 app/public/assets/seeds/（已在 .gitignore 中，版权内容不入仓库）。
// 用法：node scripts/export-vocab-seeds.mjs <excel路径> <bookId> <书名>
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import * as XLSX from 'xlsx'

const POS_PREFIX_RE = /^\(?((?:n|vt|vi|v|adj|adv|a|ad|art|prep|pron|conj|int|num|aux|abbr|pl|phrase)\.\s*(?:&\s*)?)+\)?\s*/i

function looksLikeLemma(text) {
  const trimmed = text.trim()
  if (trimmed.length === 0 || trimmed.length > 60) return false
  if (/[\u4e00-\u9fff]/.test(trimmed)) return false
  return /^[A-Za-z][A-Za-z\s'’\-.]*$/.test(trimmed)
}

function parsePosMeaning(rawText) {
  const text = rawText.trim()
  const match = text.match(POS_PREFIX_RE)
  if (!match) return { pos: '', meaningZh: text }
  return {
    pos: text.slice(0, match[0].length).replace(/\s+/g, ' ').trim(),
    meaningZh: text.slice(match[0].length).trim() || text,
  }
}

const [excelPath, bookId, title] = process.argv.slice(2)
if (!excelPath || !bookId || !title) {
  console.error('用法：node scripts/export-vocab-seeds.mjs <excel路径> <bookId> <书名>')
  process.exit(1)
}

const workbook = XLSX.read(excelPath, { type: 'file' })
const entries = []
const seen = new Set()
for (const sheetName of workbook.SheetNames) {
  const rows = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], { header: 1, raw: true })
  for (const row of rows) {
    const cells = row.map((cell) => String(cell ?? '').trim())
    if (cells.every((cell) => cell === '')) continue
    let lemma = ''
    let meaningText = ''
    if (/^\d+(\.\d+)?$/.test(cells[0] ?? '')) {
      lemma = cells[1] ?? ''
      meaningText = cells.slice(2).join(' ').trim()
    } else {
      lemma = cells[0] ?? ''
      meaningText = cells.slice(1).join(' ').trim()
    }
    if (!looksLikeLemma(lemma) || meaningText === '') continue
    const key = lemma.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    const { pos, meaningZh } = parsePosMeaning(meaningText)
    entries.push({ lemma, pos, meaningZh })
  }
}

const payload = { bookId, title, entries }
const outPath = resolve(import.meta.dirname, '../public/assets/seeds', `vocab-${bookId}.json`)
mkdirSync(dirname(outPath), { recursive: true })
writeFileSync(outPath, JSON.stringify(payload))
console.log(`已导出 ${entries.length} 条 → ${outPath}`)
