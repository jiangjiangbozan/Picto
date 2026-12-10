// 资料库扫描归类纯函数：把用户选择的文件（含 webkitRelativePath）识别为
// 真题卷 / 解析讲义 / 听力音频，并提取剑桥册号、分项与 Test/Section 信息。
// 只做文本模式识别，不碰存储与 DOM；识别失败的进「未归类」，导入预览时可人工修正册号。
import type { ResourceKind, ResourceModule, ScannedResource } from '@/models/library'

/** 支持导入的资料扩展名。 */
const PDF_RE = /\.pdf$/i
const AUDIO_RE = /\.(mp3|m4a|wav|aac|ogg)$/i

/** 中文数字（册号 1-19 以内的常见写法）。 */
const CN_DIGITS: Record<string, number> = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 }

/** 从一段文本里提取剑桥册号（剑4-19 风格命名）。 */
function extractBookNo(text: string): number | null {
  // 剑X / 剑桥X / 剑桥雅思X / 真题X /【X】/ 听力X —— 优先取两位数字。
  const patterns = [
    /剑[桥雅真桥雅思真]*?\s*(\d{1,2})/i,
    /真题\s*(\d{1,2})/i,
    /【\s*(\d{1,2})\s*】/,
    /cambridge\s*ielt[sz]\s*(\d{1,2})/i,
  ]
  for (const re of patterns) {
    const match = text.match(re)
    if (match) {
      const n = Number(match[1])
      if (n >= 1 && n <= 19) return n
    }
  }
  // 中文数字：剑十二 / 真题十九。
  const cnMatch = text.match(/(?:剑|真题)\s*([一二三四五六七八九十]{1,2})/i)
  if (cnMatch?.[1]) {
    const cn = cnMatch[1]
    if (cn === '十') return 10
    if (cn.startsWith('十')) return 10 + (CN_DIGITS[cn.slice(1)] ?? 0)
    if (cn.endsWith('十')) return (CN_DIGITS[cn.charAt(0)] ?? 0) * 10
    return CN_DIGITS[cn] ?? null
  }
  return null
}

/** 判断 PDF 是解析讲义还是真题卷（文件名/路径关键词）。 */
function detectAnalysisKeywords(text: string): boolean {
  return /(解析|精讲|范文|译文|辅导|答案|文本|讲义|真题真经|考点)/i.test(text)
}

/** 解析讲义的细分模块。 */
function detectAnalysisModule(text: string): ResourceModule {
  if (/听力/i.test(text)) return 'listening'
  if (/阅读/i.test(text)) return 'reading'
  if (/写作|作文/i.test(text)) return 'writing'
  if (/口语/i.test(text)) return 'speaking'
  return 'general'
}

/** 音频的 Test/Section 号（Test1.Section1.mp3 / Test 1 Part 1.mp3 / T1-S2 等）。 */
function detectTestSection(text: string): { testNo: number | null; sectionNo: number | null } {
  const testMatch = text.match(/(?:test|t)\s*[.\-_]?\s*(\d)/i)
  const secMatch = text.match(/(?:section|part|s)\s*[.\-_]?\s*(\d)(?!\d)/i)
  const testNo = testMatch ? Number(testMatch[1]) : null
  const sectionNo = secMatch ? Number(secMatch[1]) : null
  return {
    testNo: testNo !== null && testNo >= 1 && testNo <= 4 ? testNo : null,
    sectionNo: sectionNo !== null && sectionNo >= 1 && sectionNo <= 4 ? sectionNo : null,
  }
}

/** 音频统一归听力模块。 */
function detectAudioModule(): ResourceModule {
  return 'listening'
}

/**
 * 扫描文件清单（webkitdirectory 的 File[]，含 webkitRelativePath）归类。
 * 不去重——去重在 UI 预览阶段做（同册同名同大小合并勾选）。
 */
export function scanResources(files: File[]): ScannedResource[] {
  return files.map((file) => {
    const relativePath = (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name
    // 册号识别：优先看相对路径的目录名（如 【01】剑桥雅思1-18/剑10真题+解析/剑10音频），
    // 目录里常含合集名「1-18」会误取 1，因此先看最内层目录段，再看文件名。
    const pathParts = relativePath.split(/[/\\]/).filter(Boolean)
    const dirParts = pathParts.slice(0, -1).reverse()
    let bookNo: number | null = null
    for (const part of dirParts) {
      const n = extractBookNo(part)
      if (n !== null) {
        bookNo = n
        break
      }
    }
    if (bookNo === null) bookNo = extractBookNo(file.name)

    let kind: ResourceKind
    let module: ResourceModule
    let testNo: number | null = null
    let sectionNo: number | null = null

    if (AUDIO_RE.test(file.name)) {
      kind = 'audio'
      module = detectAudioModule()
      // 音频的 Test/Section 优先看文件名，其次目录段（如 Test1/ 目录）。
      const ts = detectTestSection(file.name)
      testNo = ts.testNo
      sectionNo = ts.sectionNo
      if (testNo === null) {
        for (const part of dirParts) {
          const cand = detectTestSection(part)
          if (cand.testNo !== null) {
            testNo = cand.testNo
            if (sectionNo === null) sectionNo = cand.sectionNo
            break
          }
        }
      }
    } else if (PDF_RE.test(file.name)) {
      const analysisSource = `${dirParts.slice(0, 3).reverse().join('/')} ${file.name}`
      const isAnalysis = detectAnalysisKeywords(analysisSource)
      kind = isAnalysis ? 'analysis' : 'exam-paper'
      module = isAnalysis ? detectAnalysisModule(analysisSource) : 'general'
    } else {
      // 不支持的类型：标记为未归类真题卷（UI 默认不勾选），由用户处理。
      kind = 'exam-paper'
      module = 'general'
    }

    return {
      file,
      relativePath,
      kind,
      bookNo,
      module,
      testNo,
      sectionNo,
      recognized: bookNo !== null && (PDF_RE.test(file.name) || AUDIO_RE.test(file.name)),
    }
  })
}

/** 预览清单去重键：同册+同名+同大小视为重复文件（如根目录与合集里的同一 PDF）。 */
export function duplicateKey(item: Pick<ScannedResource, 'bookNo' | 'file'>): string {
  return `${item.bookNo ?? 'na'}|${item.file.name}|${item.file.size}`
}

/** 展示标题：去扩展名（音频追加 Test/Section 后缀）。 */
export function resourceTitleOf(item: Pick<ScannedResource, 'file' | 'kind' | 'testNo' | 'sectionNo'>): string {
  const base = item.file.name.replace(/\.[^.]+$/, '')
  if (item.kind === 'audio' && item.testNo !== null) {
    return `${base}` // 音频文件名通常已含 TestX PartY，直接用基础名
  }
  return base
}

/** kind 的中文标签。 */
export const RESOURCE_KIND_LABELS: Record<ResourceKind, string> = {
  'exam-paper': '真题',
  analysis: '解析',
  audio: '听力音频',
}

/** module 的中文标签。 */
export const RESOURCE_MODULE_LABELS: Record<ResourceModule, string> = {
  listening: '听力',
  reading: '阅读',
  writing: '写作',
  speaking: '口语',
  general: '综合',
}
