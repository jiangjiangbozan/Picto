// 把审核决定 JSON（/review 页导出）回写进词包静态文件的 qualityStatus。
// 用法：node scripts/apply-reviews.mjs <path-to-reviews.json>
// 原则（general-agents 8.6）：只改 qualityStatus 一个字段，不动其他内容；
// 无对应词条的 entryId 记入警告；文件写回使用 2 空格缩进保持可读 diff。
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const reviewsPath = resolve(process.argv[2] ?? '')
if (!reviewsPath) {
  console.error('用法：node scripts/apply-reviews.mjs <path-to-reviews.json>')
  process.exit(1)
}

const payload = JSON.parse(readFileSync(reviewsPath, 'utf8'))
const reviews = Array.isArray(payload.reviews) ? payload.reviews : payload
if (!Array.isArray(reviews)) {
  console.error('审核决定文件缺少 reviews 数组')
  process.exit(1)
}

const packRoot = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'packs', 'environment-60')
// 分组文件数量随词库规模变化（当前 22 章 g01–g22），动态扫描目录避免硬编码范围与词库脱节。
const groupDir = join(packRoot, 'groups')
const groupFiles = readdirSync(groupDir)
  .filter((name) => name.endsWith('.json'))
  .sort()
  .map((name) => join(groupDir, name))
const files = [join(packRoot, 'pack.json'), ...groupFiles]

const decisionByEntry = new Map(reviews.map((review) => [review.entryId, review.status]))
const missing = new Set(decisionByEntry.keys())
let applied = 0

for (const file of files) {
  let pack
  try {
    pack = JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    continue // 尚未生成的分组文件跳过
  }
  const entries = Array.isArray(pack) ? pack : pack.entries
  if (!Array.isArray(entries)) continue
  for (const entry of entries) {
    const status = decisionByEntry.get(entry.id)
    if (!status) continue
    if (status !== 'accepted' && status !== 'rejected') {
      console.error(`非法状态：${entry.id} -> ${status}`)
      process.exit(1)
    }
    entry.qualityStatus = status
    missing.delete(entry.id)
    applied += 1
  }
  writeFileSync(file, `${JSON.stringify(pack, null, 2)}\n`, 'utf8')
  console.log(`已回写 ${file}（${entries.length} 词条）`)
}

console.log(`完成：应用 ${applied} 条决定`)
if (missing.size > 0) console.warn(`警告：${missing.size} 条决定未匹配到词条：${[...missing].slice(0, 20).join(', ')}`)
