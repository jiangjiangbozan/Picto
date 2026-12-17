// 配图瘦身（D44）：把 public/assets/images/ 下的词条配图（zj-*.webp）统一缩到长边 800px、WebP q=65，
// 并为列表生成 160px 缩略图到 public/assets/images/thumbs/（列表用缩略图，详情与学习卡片用 800px 图）。
// 原图不可再生（生成链接未留存），所以覆盖前先把原图复制到 scripts/.tmp/images-backup/
// （该目录已被 .gitignore 忽略）。脚本可重复执行：已备份的文件不重复备份，宽度已达标的图片跳过。
// 用法：npm run optimize:images               实际执行（备份 → 覆盖 → 生成缩略图）
//       npm run optimize:images -- --dry-run   只统计，不写任何文件
import { copyFile, mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join, resolve } from 'node:path'
import sharp from 'sharp'

const DRY_RUN = process.argv.includes('--dry-run')
const IMAGE_DIR = resolve(import.meta.dirname, '../public/assets/images')
const BACKUP_DIR = resolve(import.meta.dirname, '.tmp/images-backup')
const THUMB_DIR = join(IMAGE_DIR, 'thumbs')
const IMAGE_PATTERN = /^zj-\d{4}\.webp$/
/** 资源规范（D44）：长边 800px、质量 65；缩略图 160px、质量 78。
 *  缩略图质量从 55 上调：160px@q55 平均仅 1.8KB，出现明显色带与糊边，
 *  「有图≈没图」；q78 约 6–9KB，画质清晰且体积仍远小于原图。 */
const TARGET_WIDTH = 800
const QUALITY = 65
const THUMB_WIDTH = 160
const THUMB_QUALITY = 78
/** 同时处理的图片数：限制内存与 CPU 占用，避免瘦身时拖垮机器。 */
const CONCURRENCY = 4

/** 固定并发的工作池：逐个领取任务，结果按原顺序返回；任一任务失败则整体失败。 */
async function mapLimit(items, limit, worker) {
  const results = Array.from({ length: items.length })
  let next = 0
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const index = next
        next += 1
        results[index] = await worker(items[index], index)
      }
    }),
  )
  return results
}

function formatMB(bytes) {
  return `${(bytes / 1024 / 1024).toFixed(1)}MB`
}

async function ensureDirectory(directory) {
  if (!DRY_RUN) await mkdir(directory, { recursive: true })
}

const names = (await readdir(IMAGE_DIR)).filter((name) => IMAGE_PATTERN.test(name)).sort()
if (names.length === 0) {
  console.error(`没有找到配图：${IMAGE_DIR}`)
  process.exit(1)
}

// 1) 读取现状：尺寸与体积，决定哪些图片需要缩放。
const items = await mapLimit(names, CONCURRENCY, async (name) => {
  const file = join(IMAGE_DIR, name)
  const [meta, info] = await Promise.all([sharp(file).metadata(), stat(file)])
  return { name, file, width: meta.width ?? 0, bytes: info.size }
})
const beforeBytes = items.reduce((sum, item) => sum + item.bytes, 0)
const toShrink = items.filter((item) => item.width > TARGET_WIDTH)
console.log(
  `配图 ${items.length} 张，当前 ${formatMB(beforeBytes)}；需要缩放 ${toShrink.length} 张（宽度 > ${TARGET_WIDTH}px），已达标 ${items.length - toShrink.length} 张`,
)

// 2) 备份原图：覆盖前必须全部完成，任何一张备份失败都中止，不进入覆盖步骤。
const toBackup = toShrink.filter((item) => !existsSync(join(BACKUP_DIR, item.name)))
if (toBackup.length > 0) {
  await ensureDirectory(BACKUP_DIR)
  if (DRY_RUN) {
    console.log(`[dry-run] 将备份 ${toBackup.length} 张原图到 ${BACKUP_DIR}`)
  } else {
    await mapLimit(toBackup, CONCURRENCY, async (item) => {
      await copyFile(item.file, join(BACKUP_DIR, item.name))
    })
    console.log(`已备份 ${toBackup.length} 张原图到 ${BACKUP_DIR}`)
  }
}

// 3) 缩放并覆盖（先读进内存再写回同一路径）。
let shrunk = 0
if (toShrink.length > 0 && !DRY_RUN) {
  await mapLimit(toShrink, CONCURRENCY, async (item) => {
    const input = await readFile(item.file)
    const output = await sharp(input)
      .resize({ width: TARGET_WIDTH, withoutEnlargement: true })
      .webp({ quality: QUALITY, effort: 6 })
      .toBuffer()
    await writeFile(item.file, output)
    item.bytes = output.length
    item.width = TARGET_WIDTH
    shrunk += 1
    if (shrunk % 500 === 0 || shrunk === toShrink.length) console.log(`已缩放 ${shrunk}/${toShrink.length} 张`)
  })
}

// 4) 生成列表缩略图。
await ensureDirectory(THUMB_DIR)
let thumbBytes = 0
if (!DRY_RUN) {
  await mapLimit(items, CONCURRENCY, async (item) => {
    const input = await readFile(item.file)
    const output = await sharp(input)
      .resize({ width: THUMB_WIDTH, withoutEnlargement: true })
      .webp({ quality: THUMB_QUALITY, effort: 6 })
      .toBuffer()
    await writeFile(join(THUMB_DIR, item.name), output)
    thumbBytes += output.length
  })
} else {
  console.log(`[dry-run] 将为 ${items.length} 张图片生成 ${THUMB_WIDTH}px 缩略图到 ${THUMB_DIR}`)
}

const afterBytes = items.reduce((sum, item) => sum + item.bytes, 0)
if (DRY_RUN) {
  // 用真实抽样估算，不写任何文件：取待缩放图片中均匀分布的至多 30 张试编码。
  const stride = Math.max(1, Math.ceil(toShrink.length / 30))
  const sample = toShrink.filter((_, index) => index % stride === 0)
  let sampleBefore = 0
  let sampleAfter = 0
  let sampleThumb = 0
  for (const item of sample) {
    const input = await readFile(item.file)
    const output = await sharp(input)
      .resize({ width: TARGET_WIDTH, withoutEnlargement: true })
      .webp({ quality: QUALITY, effort: 6 })
      .toBuffer()
    const thumb = await sharp(input)
      .resize({ width: THUMB_WIDTH, withoutEnlargement: true })
      .webp({ quality: THUMB_QUALITY, effort: 6 })
      .toBuffer()
    sampleBefore += item.bytes
    sampleAfter += output.length
    sampleThumb += thumb.length
  }
  const toShrinkBytes = toShrink.reduce((sum, item) => sum + item.bytes, 0)
  if (sample.length === 0) {
    console.log(`[dry-run] 没有需要缩放的图片，配图保持 ${formatMB(beforeBytes)}`)
  } else {
    const estimatedAfter = beforeBytes - toShrinkBytes + toShrinkBytes * (sampleAfter / sampleBefore)
    console.log(
      `[dry-run] 抽样 ${sample.length} 张试编码：单张约 ${(sampleBefore / sample.length / 1024).toFixed(1)}KB → ${(sampleAfter / sample.length / 1024).toFixed(1)}KB；` +
        `预计总量 ${formatMB(beforeBytes)} → 约 ${formatMB(estimatedAfter)}，缩略图约 ${formatMB((sampleThumb / sample.length) * items.length)}`,
    )
  }
} else {
  console.log(
    `完成：配图 ${formatMB(beforeBytes)} → ${formatMB(afterBytes)}（缩放 ${shrunk} 张），缩略图 ${formatMB(thumbBytes)}（${items.length} 张）`,
  )
}
