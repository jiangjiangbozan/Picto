/**
 * 本地化单词发音：从 Word Atlas（CC BY 4.0）拉取与内置词包匹配的英/美音 MP3。
 * 词表来源：https://github.com/designfuchen/word-atlas
 * 音频为 ElevenLabs 合成语音，非真人录音、非官方雅思发音；使用前请阅读 AUDIO_CREDITS.md。
 * 脚本只用于开发者更新素材，运行时不联网；输出文件随仓库分发。
 */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const PACK_GROUPS = join(ROOT, 'src/packs/environment-60/groups')
const CACHE_JSON = join(ROOT, 'scripts/.tmp/word-atlas.json')
const ATLAS_URL = 'https://raw.githubusercontent.com/designfuchen/word-atlas/main/data/word-atlas.json'
const AUDIO_BASE = 'https://raw.githubusercontent.com/designfuchen/word-atlas/main/public/atlas/audio'
const OUT_DIR = join(ROOT, 'public/assets/audio')
const MANIFEST_PATH = join(ROOT, 'src/assets/pronunciation-manifest.json')
const CONCURRENCY = 8
const TIMEOUT_MS = 30_000

function lemmasFromPack() {
  const lemmas = new Set()
  for (const file of readdirSync(PACK_GROUPS).filter((name) => name.endsWith('.json'))) {
    const json = JSON.parse(readFileSync(join(PACK_GROUPS, file), 'utf8'))
    for (const entry of json.entries ?? []) lemmas.add(entry.lemma.toLowerCase())
  }
  return [...lemmas].sort()
}

async function loadAtlasWords() {
  if (existsSync(CACHE_JSON)) return JSON.parse(readFileSync(CACHE_JSON, 'utf8'))
  const response = await fetch(ATLAS_URL, { signal: AbortSignal.timeout(TIMEOUT_MS) })
  if (!response.ok) throw new Error(`词表下载失败：HTTP ${response.status}`)
  const words = await response.json()
  mkdirSync(dirname(CACHE_JSON), { recursive: true })
  writeFileSync(CACHE_JSON, JSON.stringify(words))
  return words
}

async function download(url, destination) {
  if (existsSync(destination) && readFileSync(destination).length > 0) return 'cached'
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      const bytes = Buffer.from(await response.arrayBuffer())
      if (bytes.length < 500) throw new Error('音频文件过小')
      writeFileSync(destination, bytes)
      return 'downloaded'
    } catch (error) {
      if (attempt === 3) throw error
      await new Promise((done) => setTimeout(done, attempt * 500))
    }
  }
  return 'failed'
}

async function main() {
  const [lemmas, atlas] = await Promise.all([lemmasFromPack(), loadAtlasWords()])
  const atlasIds = new Set(atlas.map((item) => (item.w ?? item.id ?? '').toLowerCase()).filter(Boolean))
  const targets = []
  for (const lemma of lemmas) {
    if (!atlasIds.has(lemma)) continue
    for (const accent of ['uk', 'us']) targets.push({ lemma, accent })
  }

  mkdirSync(join(OUT_DIR, 'uk'), { recursive: true })
  mkdirSync(join(OUT_DIR, 'us'), { recursive: true })

  let cursor = 0
  const counts = { cached: 0, downloaded: 0, failed: 0 }
  const failures = []
  async function worker() {
    while (cursor < targets.length) {
      const item = targets[cursor++]
      const url = `${AUDIO_BASE}/${item.accent}/${encodeURIComponent(item.lemma)}.mp3`
      const destination = join(OUT_DIR, item.accent, `${item.lemma}.mp3`)
      try {
        counts[await download(url, destination)] += 1
      } catch (error) {
        counts.failed += 1
        failures.push(`${item.accent}/${item.lemma}: ${error instanceof Error ? error.message : String(error)}`)
      }
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()))

  const manifest = {}
  for (const lemma of lemmas) {
    const files = {}
    for (const accent of ['uk', 'us']) {
      const path = `${accent}/${lemma}.mp3`
      if (existsSync(join(OUT_DIR, path)) && readFileSync(join(OUT_DIR, path)).length > 0) files[accent] = `/assets/audio/${path}`
    }
    if (files.uk || files.us) manifest[lemma] = files
  }
  writeFileSync(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`)

  const checksum = createHash('sha256').update(JSON.stringify(manifest)).digest('hex').slice(0, 12)
  writeFileSync(
    join(OUT_DIR, 'AUDIO_CREDITS.md'),
    [
      '# 单词发音来源与许可',
      '',
      '本目录的 MP3 来自 [词光 Word Atlas](https://github.com/designfuchen/word-atlas)，',
      '数据集按 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 授权，可复制、分发与改编，需署名。',
      '',
      '- 音频由 ElevenLabs 合成，非真人录音，也非剑桥/雅思官方发音；作者未逐条人工审校。',
      `- 本次仅复制与内置词包匹配的词条：${Object.keys(manifest).length} 词，英美双音合计 ${targets.length} 个文件。`,
      `- 匹配清单指纹：${checksum}（详见 src/assets/pronunciation-manifest.json）。`,
      '- 如发现发音错误或授权变更，请删除对应音频并回退浏览器语音合成。',
      '',
    ].join('\n'),
  )

  console.log(JSON.stringify({ lemmas: lemmas.length, covered: Object.keys(manifest).length, targets: targets.length, ...counts }))
  if (failures.length > 0) {
    console.error('下载失败：')
    for (const line of failures.slice(0, 30)) console.error(line)
    process.exitCode = 1
  }
}

await main()
