// 图片落地脚本（PRD 7.3）：把生成器输出的原始图转成随应用分发的 WebP 资源。
// 规则（D44 调整）：宽度 800、WebP 质量 65、单张 ≤ 200 KB；与 scripts/optimize-images.mjs 保持同一资源规范。
// 文件名按 {groupId}-{序号}.webp 放入 public/assets/images/。
// 用法：node scripts/process-images.mjs
import { readdir, stat } from 'node:fs/promises'
import { basename, join, resolve } from 'node:path'
import sharp from 'sharp'

const SOURCE_DIR = resolve(import.meta.dirname, '.tmp')
const TARGET_DIR = resolve(import.meta.dirname, '../public/assets/images')
const MAX_BYTES = 200 * 1024
const WIDTH = 800

const files = (await readdir(SOURCE_DIR)).filter((name) => /\.(jpe?g|png|webp)$/i.test(name))

for (const file of files) {
  const name = basename(file, file.slice(file.lastIndexOf('.')))
  const source = join(SOURCE_DIR, file)
  const target = join(TARGET_DIR, `${name}.webp`)
  const sourceBytes = (await stat(source)).size

  // 先按质量 65 压缩，仍超限则逐档降质；图像尺寸由生成器输出，这里统一缩到 800px 宽。
  let quality = 65
  let output = null
  while (quality >= 40) {
    output = await sharp(source)
      .resize({ width: WIDTH, withoutEnlargement: true })
      .webp({ quality })
      .toBuffer()
    if (output.length <= MAX_BYTES) break
    quality -= 8
  }
  await sharp(output).toFile(target)
  console.log(
    `${name}.webp  ${(sourceBytes / 1024).toFixed(0)}KB -> ${(output.length / 1024).toFixed(0)}KB  (quality ${quality})`,
  )
}
