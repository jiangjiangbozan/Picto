// 词包补丁脚本（PRD 7.3）：把助记与 A 组图片映射写入词包 JSON，并生成 A/B 实验分组。
// 幂等可重复运行；只改本脚本负责的字段，不动人工词条内容。用法：node scripts/patch-pack.mjs
import { existsSync } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'

const ROOT = resolve(import.meta.dirname, '..')
const PACK_PATH = resolve(ROOT, 'src/packs/environment-60/pack.json')
const EXPERIMENT_PATH = resolve(ROOT, 'src/packs/environment-60/experiment.json')
const MNEMONICS_PATH = resolve(ROOT, 'scripts/content/mnemonics.json')
const IMAGE_MAP_PATH = resolve(ROOT, 'scripts/content/image-map.json')
const IMAGES_DIR = resolve(ROOT, 'public/assets/images')

const pack = JSON.parse(await readFile(PACK_PATH, 'utf8'))
const mnemonics = JSON.parse(await readFile(MNEMONICS_PATH, 'utf8'))
const imageMap = JSON.parse(await readFile(IMAGE_MAP_PATH, 'utf8'))

const entryIds = new Set(pack.entries.map((entry) => entry.id))
const missingMnemonics = [...entryIds].filter((id) => typeof mnemonics[id] !== 'string')
if (missingMnemonics.length > 0) throw new Error(`缺少助记的词条：${missingMnemonics.join(', ')}`)

for (const entry of pack.entries) {
  entry.mnemonic = mnemonics[entry.id]
  entry.imageFile = imageMap[entry.id]
}

const groupA = Object.keys(imageMap)
if (groupA.length !== 30) throw new Error(`A 组词数应为 30，实际 ${groupA.length}`)
for (const id of groupA) {
  if (!entryIds.has(id)) throw new Error(`A 组引用了不存在的词条：${id}`)
  if (!existsSync(resolve(IMAGES_DIR, imageMap[id]))) throw new Error(`图片文件缺失：${imageMap[id]}`)
}
const groupB = pack.entries.map((entry) => entry.id).filter((id) => !imageMap[id])
if (groupA.length + groupB.length !== entryIds.size) throw new Error('A/B 分组没有覆盖全部词条')

const experiment = {
  description:
    '60 词图像对照实验分组（PRD 1.3）：A 组卡片展示场景图，B 组暂不展示；' +
    '两组学习流程与测试间隔一致。7 日延迟回忆测试后向 B 组开放图片。',
  groupA,
  groupB,
}

await writeFile(PACK_PATH, `${JSON.stringify(pack, null, 2)}\n`, 'utf8')
await writeFile(EXPERIMENT_PATH, `${JSON.stringify(experiment, null, 2)}\n`, 'utf8')
console.log(`patch done: A=${groupA.length}, B=${groupB.length}, mnemonic=${pack.entries.length}`)
