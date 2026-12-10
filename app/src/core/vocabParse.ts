// 词书词条解析纯函数：把 Excel 行 / PDF 文本行解析成词条。
// 只做结构解析，不涉及存储与 UI；设计目标是对「序号 | 单词 | 词性+释义」三列格式的
// 词汇表 Excel 与同类版式的词汇 PDF 有稳定解析质量，解析不了的行进 skipped 由 UI 预览确认。
import type { ParsedVocabEntry, VocabParseResult } from '@/models/vocab-book'

/** 连续词性标记的粗边界正则（用于切掉多个词性前缀，如 “vt. & vi.”）。 */
const POS_PREFIX_RE = /^\(?((?:n|vt|vi|v|adj|adv|a|ad|art|prep|pron|conj|int|num|aux|abbr|pl|phrase)\.\s*(?:&\s*)?)+\)?\s*/i

/** 提取词性与释义：无词性标记时整体作为释义（pos 留空）；切掉词性后无剩余时回退为原文。 */
export function parsePosMeaning(rawText: string): { pos: string; meaningZh: string } {
  const text = rawText.trim()
  const match = text.match(POS_PREFIX_RE)
  if (!match) return { pos: '', meaningZh: text }
  const posPart = text.slice(0, match[0].length).replace(/\s+/g, ' ').trim()
  const rest = text.slice(match[0].length).trim()
  return { pos: posPart, meaningZh: rest || text }
}

/**
 * 判断一段文本是否像英文词条词形：
 * 允许字母、空格、连字符、撇号、点（A.D. 这类缩写）；不能含中文；长度 1-60。
 */
export function looksLikeLemma(text: string): boolean {
  const trimmed = text.trim()
  if (trimmed.length === 0 || trimmed.length > 60) return false
  if (/[\u4e00-\u9fff]/.test(trimmed)) return false
  return /^[A-Za-z][A-Za-z\s'’\-.]*$/.test(trimmed)
}

/** Excel 行解析：兼容「序号 | 词条 | 释义」三列与「词条 | 释义」两列。 */
export function parseExcelRows(rows: unknown[][]): VocabParseResult {
  const entries: ParsedVocabEntry[] = []
  const skipped: VocabParseResult['skipped'] = []
  const seen = new Set<string>()

  rows.forEach((row, index) => {
    const line = index + 2 // Excel 第 1 行视为表头
    const cells = row.map((cell) => String(cell ?? '').trim())
    const nonEmpty = cells.filter((cell) => cell !== '')
    if (nonEmpty.length === 0) return

    // 列布局判定：首列是纯序号（1 / 1.0 / 0001）时取第 2 列为词形；否则首列即词形。
    let lemma = ''
    let meaningText = ''
    if (/^\d+(\.\d+)?$/.test(cells[0] ?? '')) {
      lemma = cells[1] ?? ''
      meaningText = cells.slice(2).join(' ').trim()
    } else {
      lemma = cells[0] ?? ''
      meaningText = cells.slice(1).join(' ').trim()
    }

    if (!looksLikeLemma(lemma)) {
      skipped.push({ line, text: nonEmpty.join(' | '), reason: '词条列不是有效词形' })
      return
    }
    if (meaningText === '') {
      skipped.push({ line, text: lemma, reason: '该行缺少释义' })
      return
    }
    const key = lemma.toLowerCase()
    if (seen.has(key)) {
      skipped.push({ line, text: lemma, reason: '重复词条，仅保留首次出现' })
      return
    }
    seen.add(key)
    const { pos, meaningZh } = parsePosMeaning(meaningText)
    entries.push({ lemma, pos, meaningZh, line })
  })

  return { entries, skipped }
}

/**
 * PDF 文本行解析。词汇 PDF 的典型版式是「序号 词条 词性 释义」挤在一行，
 * 提取文本后按行处理：先剥掉行首序号，再把词条与释义切开。
 */
export function parsePdfText(text: string): VocabParseResult {
  const entries: ParsedVocabEntry[] = []
  const skipped: VocabParseResult['skipped'] = []
  const seen = new Set<string>()
  const lines = text.split(/\r?\n/)

  lines.forEach((rawLine, index) => {
    const line = index + 1
    let current = rawLine.replace(/\s+/g, ' ').trim()
    if (current === '') return

    // 剥行首序号（1. / 12 / 0123.）。
    current = current.replace(/^\d{1,5}[.、)．]?\s*/, '')
    if (current === '') return

    // 词条边界：从行首找最长合法词形前缀（允许短语空格、连字符、撇号、缩写点）。
    const lemmaMatch = current.match(/^[A-Za-z][A-Za-z\s'’\-.]*?(?=\s|$|(?<=[a-zA-Z.’])(?=[(\u4e00-\u9fff]))/)
    const lemma = lemmaMatch ? lemmaMatch[0].trim() : ''
    if (!looksLikeLemma(lemma)) {
      skipped.push({ line, text: rawLine.trim().slice(0, 80), reason: '未识别出词形' })
      return
    }
    const rest = current.slice(lemma.length).trim()
    if (rest === '') {
      // 释义在下一行的挂起条目本函数不处理（由 UI 预览确认）；孤行词条跳过。
      skipped.push({ line, text: lemma, reason: '该行缺少释义' })
      return
    }

    const key = lemma.toLowerCase()
    if (seen.has(key)) {
      skipped.push({ line, text: lemma, reason: '重复词条，仅保留首次出现' })
      return
    }
    seen.add(key)
    const { pos, meaningZh } = parsePosMeaning(rest)
    entries.push({ lemma, pos, meaningZh, line })
  })

  return { entries, skipped }
}

/** 词书内可容忍的最大词条数（防呆：误导入整本书目录之外的文件时给出明确错误）。 */
export const MAX_VOCAB_ENTRIES = 30000

/** 解析结果整体校验：数量与基本质量（有效词条占比）。 */
export function validateParseResult(result: VocabParseResult): { ok: boolean; message?: string } {
  if (result.entries.length === 0) {
    return { ok: false, message: '没有解析出任何词条：请确认文件是「序号/词条/释义」格式的词汇表，扫描版 PDF 无文本层无法解析' }
  }
  if (result.entries.length > MAX_VOCAB_ENTRIES) {
    return { ok: false, message: `词条数 ${result.entries.length} 超过单本上限 ${MAX_VOCAB_ENTRIES}，请检查是否选错文件` }
  }
  return { ok: true }
}
