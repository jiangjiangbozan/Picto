/**
 * 从 Wiktionary / Wikimedia Commons（CC BY-SA / CC0 / PD）补齐词包缺口词的真人发音 MP3。
 * 解决的需求：Word Atlas（CC BY 4.0）已用尽（上游 7298 词固定），词包仍有数百词无本地发音；
 * 收录规则分两级：优先 En-us/En-uk 前缀或 _US/_UK 后缀的英美录音，没有时再收一条通用英语录音
 * （Lingua Libre LL-Q1860 (eng)、En-au/nz/in 等口音），落到 manifest 的 en 桶，不冒充英美口音。
 * 数据来源：en.wiktionary media-list API + Commons imageinfo API；许可逐条记录进 WIKTIONARY_CREDITS.json。
 * 脚本只用于开发者更新素材，运行时不联网逻辑不进应用；输出文件随仓库分发。
 * 支持 --list <词表> 定向补跑、--titles <json> 修正词条标题（大小写/变音符号/连字符差异），
 * 且每处理完一个词就落盘 manifest 与许可记录，中断后可续跑。
 */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const PACK_GROUPS = join(ROOT, 'src/packs/environment-60/groups')
const OUT_DIR = join(ROOT, 'public/assets/audio')
const MANIFEST_PATH = join(ROOT, 'src/assets/pronunciation-manifest.json')
const CREDITS_PATH = join(ROOT, 'public/assets/audio/WIKTIONARY_CREDITS.json')
const CONCURRENCY = 1
const TIMEOUT_MS = 30_000
const MIN_AUDIO_BYTES = 500
const USER_AGENT = 'Picto-pronunciation-fetcher/1.0 (local dev script; CC BY-SA attribution recorded)'
const BASE_DELAY_MS = 1000

/** 词包全部词条（小写去重），与 fetch-pronunciation.mjs 同口径。 */
function lemmasFromPack() {
  const lemmas = new Set()
  for (const file of readdirSync(PACK_GROUPS).filter((name) => name.endsWith('.json'))) {
    const json = JSON.parse(readFileSync(join(PACK_GROUPS, file), 'utf8'))
    for (const entry of json.entries ?? []) lemmas.add(entry.lemma.toLowerCase())
  }
  return [...lemmas].sort()
}

/**
 * 读取 --list 指定的词表（字符串数组），用于只补跑尚未落盘的子集。
 * 去重并统一小写，保证与词包/manifest 的键口径一致。
 */
function lemmasFromList(listPath) {
  const raw = JSON.parse(readFileSync(resolve(ROOT, listPath), 'utf8'))
  if (!Array.isArray(raw) || raw.some((item) => typeof item !== 'string')) {
    throw new Error(`--list 词表必须是字符串数组：${listPath}`)
  }
  return [...new Set(raw.map((item) => item.toLowerCase()))].sort()
}

/**
 * 续跑时接着已有许可记录写。整份覆盖会让前几轮已记录的 CC BY-SA 署名信息丢失。
 */
function readCredits() {
  if (!existsSync(CREDITS_PATH)) return []
  return JSON.parse(readFileSync(CREDITS_PATH, 'utf8'))
}

/** 带 429 退避处理的 fetch，遵守 Retry-After */
async function apiFetch(url, attempt = 0) {
  const resp = await fetch(url, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { 'User-Agent': USER_AGENT }
  })

  if (resp.status === 429) {
    const retryAfter = Number(resp.headers.get('Retry-After') ?? 3)
    console.warn(`\n[429 限流] 等待 ${retryAfter}s: ${url}`)
    await new Promise(done => setTimeout(done, retryAfter * 1000))
    return apiFetch(url, attempt + 1)
  }

  if (!resp.ok) throw new Error(`HTTP ${resp.status}`)
  return resp
}

/** 查询词条页面上的音频文件名列表（pageTitle 可与 lemma 不同，用于大小写/变音符号/连字符差异）。 */
async function listAudioFiles(pageTitle) {
  const api = `https://en.wiktionary.org/api/rest_v1/page/media-list/${encodeURIComponent(pageTitle)}`
  const data = await (await apiFetch(api)).json()
  return (data.items ?? [])
    .filter((item) => item.type === 'audio' && typeof item.title === 'string')
    .map((item) => item.title)
}

/**
 * 按文件名判别口音归属：
 * - 返回 'uk' / 'us'：文件名带明确口音标注，可收录；
 * - 返回 null：无标注或非英美口音（au/ca/nz/in/LL-Q1860 无标注等），不收录。
 * 标注有两种历史写法：En-us-/En-uk- 前缀，以及 Jewish_US.ogg 这类 _US/_UK 后缀。
 */
function classifyAccent(title) {
  if (/^file:en-us[-_.\s]/i.test(title)) return 'us'
  if (/^file:en-uk[-_.\s]/i.test(title)) return 'uk'
  if (/^file:en-gb[-_.\s]/i.test(title)) return 'uk'
  if (/_us\.(?:ogg|oga|mp3|wav|flac)$/i.test(title)) return 'us'
  if (/_uk\.(?:ogg|oga|mp3|wav|flac)$/i.test(title)) return 'uk'
  // Lingua Libre 英语录音（LL-Q1860 (eng)-…，文件名里的空格有时是下划线）。
  if (/^file:ll-q\d+[\s_]*\(eng\)/i.test(title)) return 'en'
  // 澳/新/印等英语口音：仍是真人英语，无英美标注，归入通用英语兜底。
  if (/^file:en-(?!us|uk)[a-z]{2}[-_.\s]/i.test(title)) return 'en'
  return null
}

/** 查 Commons imageinfo：原始文件 URL + 许可与作者（CC BY-SA 署名义务）。 */
async function fetchImageInfo(title) {
  const api =
    'https://commons.wikimedia.org/w/api.php?action=query&format=json&formatversion=2' +
    `&prop=imageinfo&iiprop=url%7Cextmetadata&titles=${encodeURIComponent(title)}`
  const data = await (await apiFetch(api)).json()
  const page = (data.query?.pages ?? [])[0]
  const info = page?.imageinfo?.[0]
  if (!info) throw new Error('imageinfo 为空')
  const meta = info.extmetadata ?? {}
  const strip = (value) => (value ?? '').replace(/<[^>]+>/g, '').trim()
  return {
    url: info.url,
    license: strip(meta.LicenseShortName?.value),
    artist: strip(meta.Artist?.value),
    descriptionUrl: info.descriptionUrl ?? '',
  }
}

/** MediaWiki 约定：文件名 MD5 前缀分桶，转码 MP3 固定在 /transcoded/ 路径下。 */
function transcodeMp3Url(originalUrl, fileName) {
  const digest = createHash('md5').update(fileName).digest('hex')
  const base = `https://upload.wikimedia.org/wikipedia/commons/transcoded/${digest[0]}/${digest.slice(0, 2)}/${encodeURIComponent(fileName)}`
  return `${base}/${encodeURIComponent(fileName)}.mp3`
}

/** 下载并校验字节数；失败重试 3 次，最终失败抛给上层记录。 */
async function downloadMp3(url, destination) {
  if (existsSync(destination) && readFileSync(destination).length >= MIN_AUDIO_BYTES) return 'cached'
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      const bytes = Buffer.from(await (await apiFetch(url)).arrayBuffer())
      if (bytes.length < MIN_AUDIO_BYTES) throw new Error(`音频过小（${bytes.length}B）`)
      writeFileSync(destination, bytes)
      return 'downloaded'
    } catch (error) {
      if (attempt === 3) throw error
      await new Promise((done) => setTimeout(done, attempt * 500))
    }
  }
  throw new Error('不可达的分支：下载循环已穷尽')
}

async function main() {
  // 前置建好目录，避免 ENOENT
  mkdirSync(join(OUT_DIR, 'us'), { recursive: true })
  mkdirSync(join(OUT_DIR, 'uk'), { recursive: true })
  mkdirSync(join(OUT_DIR, 'en'), { recursive: true })
  mkdirSync(join(ROOT, 'scripts/.tmp'), { recursive: true })

  const manifest = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'))
  const listIndex = process.argv.indexOf('--list')
  if (listIndex !== -1 && !process.argv[listIndex + 1]) throw new Error('--list 需要一个词表路径参数')
  const listPath = listIndex === -1 ? null : process.argv[listIndex + 1]
  const missing = listPath
    ? lemmasFromList(listPath)
    : lemmasFromPack().filter((lemma) => !(lemma in manifest))
  const total = missing.length
  console.log(`待处理词：${total}${listPath ? `（词表 ${listPath}）` : ''}`)

  const titlesIndex = process.argv.indexOf('--titles')
  if (titlesIndex !== -1 && !process.argv[titlesIndex + 1]) throw new Error('--titles 需要一个映射文件路径参数')
  /** lemma → 维基词条标题：词包用小写/英式拼写，维基词条可能是 Jewish、New Zealand、El Niño。 */
  const pageTitles = titlesIndex === -1 ? {} : JSON.parse(readFileSync(resolve(ROOT, process.argv[titlesIndex + 1]), 'utf8'))

  const credits = readCredits()
  const credited = new Set(credits.map((entry) => `${entry.word}\u0000${entry.accent}`))
  const counts = { cached: 0, downloaded: 0, failed: 0, unlabeled: 0, otherAccent: 0 }
  const failures = []
  let finished = 0

  /** 每词落盘：中断（Ctrl+C、断网）后 manifest 与许可记录不会退回本轮开始前。 */
  function persist() {
    writeFileSync(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`)
    writeFileSync(CREDITS_PATH, `${JSON.stringify(credits, null, 2)}\n`)
  }

  function printProgress(currentWord) {
    const percent = ((finished / total) * 100).toFixed(1)
    const barWidth = 30
    const filled = Math.round((finished / total) * barWidth)
    const bar = '█'.repeat(filled) + '░'.repeat(barWidth - filled)
    process.stdout.write(`\r[${bar}] ${percent}% | ${finished}/${total} | 当前：${currentWord}`)
  }

  /** 落一条音频：下载 → manifest 路径 → 许可记录，同词同口音只写一次。 */
  async function storeAudio(word, accent, title) {
    const info = await fetchImageInfo(title)
    const fileName = decodeURIComponent(new URL(info.url).pathname.split('/').pop())
    const destination = join(OUT_DIR, accent, `${word}.mp3`)
    counts[await downloadMp3(transcodeMp3Url(info.url, fileName), destination)] += 1
    manifest[word] = { ...manifest[word], [accent]: `/assets/audio/${accent}/${word}.mp3` }
    const creditKey = `${word}\u0000${accent}`
    if (!credited.has(creditKey)) {
      credits.push({ word, accent, file: title, license: info.license, artist: info.artist, source: info.descriptionUrl })
      credited.add(creditKey)
    }
  }

  async function worker() {
    while (cursor < missing.length) {
      const word = missing[cursor++]
      try {
        printProgress(word)
        const audioTitles = await listAudioFiles(pageTitles[word] ?? word)
        let recorded = false
        for (const accent of ['uk', 'us']) {
          const title = audioTitles.find((name) => classifyAccent(name) === accent)
          if (!title) continue
          await storeAudio(word, accent, title)
          recorded = true
        }
        // 没有英美标注时收一条通用英语录音（Lingua Libre / 澳新印等口音），不让整词落空。
        if (!recorded) {
          const englishTitle = audioTitles.find((name) => classifyAccent(name) === 'en')
          if (englishTitle) {
            await storeAudio(word, 'en', englishTitle)
            recorded = true
          }
        }
        if (!recorded && audioTitles.length > 0) {
          counts.unlabeled += 1
        }
      } catch (error) {
        console.error(`\n[ERR] ${word}:`, error.message)
        counts.failed += 1
        failures.push(`${word}: ${error instanceof Error ? error.message : String(error)}`)
      }
      persist()
      finished++
      printProgress(word)
      await new Promise(done => setTimeout(done, BASE_DELAY_MS))
    }
  }

  let cursor = 0
  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()))

  process.stdout.write('\n')
  persist()

  const checksum = createHash('sha256').update(JSON.stringify(credits)).digest('hex').slice(0, 12)
  console.log(JSON.stringify({ missing: missing.length, credits: credits.length, checksum, ...counts }))
  if (failures.length > 0) {
    console.error('失败词条（写入 .tmp/wiktionary-residual.json 供后续处理）：')
    for (const line of failures.slice(0, 30)) console.error(line)
    writeFileSync(join(ROOT, 'scripts/.tmp/wiktionary-residual.json'), `${JSON.stringify(failures, null, 2)}\n`)
    process.exitCode = 1
  }
}

await main()
