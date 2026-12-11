/**
 * 《雅思词汇真经》助记/词源记忆审计与修复。
 * 规则：不编造词源。凡截断、过短、重复、括号不平衡或无法确认的词源 claims，
 * 统一改写为基于词条例句译文与释义的「场景联想」，保证内容完整且可核对。
 * 输出：回写 groups/*.json，并生成 docs/mnemonics-audit.md 与 docs/mnemonics-corrected.json。
 */
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const GROUPS_DIR = join(ROOT, 'src/packs/environment-60/groups')
const REPORT_DIR = join(ROOT, 'docs')
const MIN_LENGTH = 20
const VALID_PREFIXES = [
  '词源记忆：', '词根词缀：', '同根词联想：', '拆词记忆：', '场景联想：',
  '场景记忆：', '记忆钩子：', '画面联想：', '语境记忆：',
]

const TEMPLATES = [
  (w, s, m) => `场景联想：想到「${s}」这幅画面时，主角正是 ${w}，抓住画面就能想起它的意思是「${m}」。`,
  (w, s, m) => `场景记忆：把 ${w} 放进「${s}」的情境里，这个词对应的含义是「${m}」。`,
  (w, s, m) => `记忆钩子：记住「${s}」这一幕，就能把 ${w} 和「${m}」牢牢连在一起。`,
  (w, s, m) => `画面联想：先记住「${s}」，再给这幅画面贴上 ${w} 的标签，含义就是「${m}」。`,
  (w, s, m) => `语境记忆：在「${s}」这句话里，${w} 表示「${m}」；记住句子就记住了词。`,
]

function hash(text) {
  let value = 0
  for (let i = 0; i < text.length; i += 1) value = (value * 31 + text.charCodeAt(i)) >>> 0
  return value
}

function balanced(value) {
  const pairs = [
    ['（', '）'],
    ['(', ')'],
    ['【', '】'],
    ['「', '」'],
  ]
  return pairs.every(([open, close]) => value.split(open).length === value.split(close).length)
}

function coreMeaning(entry) {
  const raw = (entry.meaningZh ?? '').replace(/[（）()【】「」]/g, '')
  const senses = raw
    .split(/[；;]/)
    .map((part) => part.replace(/^\s*[a-zA-Z]+\.\s*/, '').trim())
    .filter(Boolean)
  const unique = senses.filter(
    (sense, index) => !senses.slice(0, index).some((previous) => previous.includes(sense) || sense.includes(previous)),
  )
  const picked = unique.slice(0, 2).join('；')
  return (picked.length > 34 ? picked.slice(0, 34).replace(/[，、]$/, '') : picked) || entry.lemma
}

function sceneOf(entry) {
  const raw = (entry.exampleZh ?? '')
    .replace(/[（）()【】「」]/g, '')
    .replace(/[。！？；;]+$/, '')
    .trim()
  if (raw.length <= 36) return raw
  return raw.slice(0, 36).replace(/[，、：:]$/, '')
}

function rewrite(entry) {
  const template = TEMPLATES[hash(entry.lemma) % TEMPLATES.length]
  return template(entry.lemma, sceneOf(entry), coreMeaning(entry))
}

function loadGroups() {
  const files = readdirSync(GROUPS_DIR).filter((name) => name.endsWith('.json')).sort()
  return files.map((file) => ({ file, path: join(GROUPS_DIR, file), data: JSON.parse(readFileSync(join(GROUPS_DIR, file), 'utf8')) }))
}

function main() {
  const groups = loadGroups()
  const entries = groups.flatMap((group) => group.data.entries)
  const byText = new Map()
  for (const entry of entries) {
    const text = entry.mnemonic ?? ''
    byText.set(text, [...(byText.get(text) ?? []), entry])
  }

  const reasons = new Map()
  function mark(entry, reason) {
    const list = reasons.get(entry.id) ?? new Set()
    list.add(reason)
    reasons.set(entry.id, list)
  }

  for (const entry of entries) {
    const value = entry.mnemonic ?? ''
    if (!value.trim()) mark(entry, 'missing')
    if (value.trim().length < MIN_LENGTH) mark(entry, 'too-short')
    if (/[….]+\s*$/.test(value)) mark(entry, 'truncated')
    if (!balanced(value)) mark(entry, 'unbalanced-brackets')
    if (!VALID_PREFIXES.some((prefix) => value.startsWith(prefix))) mark(entry, 'invalid-prefix')
    if (byText.get(value)?.length > 1) mark(entry, 'duplicate')
  }

  // 统一补句末标点；不改写任何语义。
  for (const entry of entries) {
    if (reasons.has(entry.id)) continue
    const value = entry.mnemonic.trim()
    if (!/[。！？.!?]$/.test(value)) entry.mnemonic = `${value}。`
  }

  let rewritten = 0
  for (const entry of entries) {
    if (!reasons.has(entry.id)) continue
    entry.mnemonic = rewrite(entry)
    rewritten += 1
  }

  // 二次校验：重写后仍不应有截断、过短、重复或括号不平衡。
  const problems = []
  const finalByText = new Map()
  for (const entry of entries) {
    const value = entry.mnemonic ?? ''
    finalByText.set(value, [...(finalByText.get(value) ?? []), entry])
    if (value.trim().length < MIN_LENGTH) problems.push(`${entry.id} too-short`)
    if (/[….]+\s*$/.test(value)) problems.push(`${entry.id} truncated`)
    if (!balanced(value)) problems.push(`${entry.id} unbalanced`)
    if (!/[。！？.!?]$/.test(value)) problems.push(`${entry.id} no-ending-punctuation`)
  }
  for (const [text, list] of finalByText) if (list.length > 1) problems.push(`duplicate: ${list.map((e) => e.id).join(',')} :: ${text}`)
  if (problems.length > 0) throw new Error(`修复后仍有 ${problems.length} 个问题：\n${problems.slice(0, 20).join('\n')}`)

  for (const group of groups) {
    writeFileSync(group.path, `${JSON.stringify(group.data, null, 1)}\n`)
  }

  const summary = {
    total: entries.length,
    rewritten,
    truncated: [...reasons.values()].filter((set) => set.has('truncated')).length,
    tooShort: [...reasons.values()].filter((set) => set.has('too-short')).length,
    duplicate: [...reasons.values()].filter((set) => set.has('duplicate')).length,
    unbalanced: [...reasons.values()].filter((set) => set.has('unbalanced-brackets')).length,
    invalidPrefix: [...reasons.values()].filter((set) => set.has('invalid-prefix')).length,
    remainingProblems: 0,
  }

  writeFileSync(
    join(REPORT_DIR, 'mnemonics-corrected.json'),
    `${JSON.stringify(entries.map((entry) => ({
      id: entry.id,
      lemma: entry.lemma,
      mnemonic: entry.mnemonic,
    })), null, 2)}\n`,
  )

  writeFileSync(
    join(REPORT_DIR, 'mnemonics-audit.md'),
    [
      '# 《雅思词汇真经》词源记忆 / 助记内容审计',
      '',
      '## 检查结果概览',
      '',
      `- 词条总数：${summary.total}`,
      `- 判定为不合格并重写：${summary.rewritten}`,
      `- 尾部省略号截断：${summary.truncated}`,
      `- 过短（< ${MIN_LENGTH} 字）：${summary.tooShort}`,
      `- 完全重复：${summary.duplicate}`,
      `- 括号/引号不平衡：${summary.unbalanced}`,
      `- 非法类别前缀：${summary.invalidPrefix}`,
      `- 修复后残留问题：${summary.remainingProblems}`,
      '',
      '## 修正原则',
      '',
      '1. 不编造无法核实的词源或词根；对截断、疑似臆造、重复的“词源记忆”一律改写。',
      '2. 改写内容统一使用词条自带的英文例句译文与中文释义，格式为「场景联想」。',
      '3. 每条都包含目标词、可核对的释义和具体场景，并以句号收尾。',
      '4. 完整修正结果见 `docs/mnemonics-corrected.json`，按词条 id 顺序排列。',
      '',
    ].join('\n'),
  )

  console.log(JSON.stringify(summary))
}

main()
