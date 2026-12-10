// 套题 JSON 的边界校验：外部输入（内置文件、用户导入）统一走这里，校验通过才得到可信类型。
// 只做结构与引用完整性校验，不做业务判分；判分逻辑在 core/exam.ts。
import { isObjectiveKind } from '@/core/exam'
import type {
  ExamModule,
  ExamPaper,
  ExamPart,
  ExamPassage,
  ExamQuestion,
  ExamQuestionKind,
  ExamSection,
} from '@/models/exam'

const MODULES: ExamModule[] = ['listening', 'reading', 'writing', 'speaking']
const KINDS: ExamQuestionKind[] = [
  'single-choice',
  'fill-blank',
  'true-false-not-given',
  'yes-no-not-given',
  'matching',
  'essay',
  'speaking',
]

/** 判定类题目选项固定为 TRUE/FALSE/NOT GIVEN 或 YES/NO/NOT GIVEN，套题里不重复写 options。 */
const JUDGEMENT_KINDS: ExamQuestionKind[] = ['true-false-not-given', 'yes-no-not-given']

function fail(path: string, message: string): never {
  throw new Error(`套题数据不合法：${path} ${message}`)
}

function asRecord(value: unknown, path: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) fail(path, '应为对象')
  return value as Record<string, unknown>
}

function readString(source: Record<string, unknown>, key: string, path: string): string {
  const value = source[key]
  if (typeof value !== 'string' || value.trim().length === 0) fail(`${path}.${key}`, '应为非空字符串')
  return value
}

function readOptionalString(source: Record<string, unknown>, key: string, path: string): string | undefined {
  const value = source[key]
  if (value === undefined) return undefined
  if (typeof value !== 'string' || value.trim().length === 0) fail(`${path}.${key}`, '应为非空字符串')
  return value
}

function readNumber(source: Record<string, unknown>, key: string, path: string): number {
  const value = source[key]
  if (typeof value !== 'number' || !Number.isFinite(value)) fail(`${path}.${key}`, '应为数字')
  return value
}

function readOptionalNumber(source: Record<string, unknown>, key: string, path: string): number | undefined {
  const value = source[key]
  if (value === undefined) return undefined
  if (typeof value !== 'number' || !Number.isFinite(value)) fail(`${path}.${key}`, '应为数字')
  return value
}

function readArray(source: Record<string, unknown>, key: string, path: string): unknown[] {
  const value = source[key]
  if (!Array.isArray(value)) fail(`${path}.${key}`, '应为数组')
  return value
}

function readStringArray(source: Record<string, unknown>, key: string, path: string): string[] {
  return readArray(source, key, path).map((item, index) => {
    if (typeof item !== 'string' || item.trim().length === 0) fail(`${path}.${key}[${index}]`, '应为非空字符串')
    return item
  })
}

function readOptionalStringArray(source: Record<string, unknown>, key: string, path: string): string[] | undefined {
  if (source[key] === undefined) return undefined
  const items = readStringArray(source, key, path)
  if (items.length === 0) fail(`${path}.${key}`, '不能为空数组')
  return items
}

function parseQuestion(raw: unknown, path: string, optionsInherited: string[] | undefined): ExamQuestion {
  const source = asRecord(raw, path)
  const kind = readString(source, 'kind', path) as ExamQuestionKind
  if (!KINDS.includes(kind)) fail(`${path}.kind`, `不支持题型 ${kind}`)

  const id = readString(source, 'id', path)
  const number = readNumber(source, 'number', path)
  const prompt = readString(source, 'prompt', path)
  const options = readOptionalStringArray(source, 'options', path)
  const answer = readOptionalStringArray(source, 'answer', path)
  const minWords = readOptionalNumber(source, 'minWords', path)
  const bullets = readOptionalStringArray(source, 'bullets', path)
  const explanation = readOptionalString(source, 'explanation', path)
  const imageAssetId = readOptionalString(source, 'imageAssetId', path)

  if (!Number.isInteger(number) || number <= 0) fail(`${path}.number`, '应为正整数')
  if (isObjectiveKind(kind)) {
    if (!answer || answer.length === 0) fail(`${path}.answer`, '客观题必须提供标准答案')
    if (kind !== 'fill-blank' && !JUDGEMENT_KINDS.includes(kind) && (options ?? optionsInherited ?? []).length < 2) {
      fail(`${path}.options`, '选择题需要至少两个选项')
    }
  } else if (answer && answer.length > 0) {
    fail(`${path}.answer`, '写作/口语题不应提供标准答案')
  }
  if (minWords !== undefined && (!Number.isInteger(minWords) || minWords <= 0)) fail(`${path}.minWords`, '应为正整数')

  return {
    id,
    number,
    kind,
    prompt,
    ...(options ? { options } : {}),
    ...(answer ? { answer } : {}),
    ...(minWords !== undefined ? { minWords } : {}),
    ...(bullets ? { bullets } : {}),
    ...(explanation !== undefined ? { explanation } : {}),
    ...(imageAssetId !== undefined ? { imageAssetId } : {}),
  }
}

function parsePart(raw: unknown, path: string): ExamPart {
  const source = asRecord(raw, path)
  const options = readOptionalStringArray(source, 'options', path)
  const questions = readArray(source, 'questions', path).map((item, index) =>
    parseQuestion(item, `${path}.questions[${index}]`, options),
  )
  if (questions.length === 0) fail(`${path}.questions`, '至少需要一道题')

  const audioPath = `${path}.audio`
  const audioSource = source.audio === undefined ? undefined : asRecord(source.audio, audioPath)
  const audioFile = audioSource === undefined ? undefined : readOptionalString(audioSource, 'file', audioPath)
  const audioResource = audioSource === undefined ? undefined : readOptionalString(audioSource, 'resourceId', audioPath)
  const audio =
    audioSource === undefined
      ? undefined
      : {
          ...(audioFile !== undefined ? { file: audioFile } : {}),
          ...(audioResource !== undefined ? { resourceId: audioResource } : {}),
          transcript: readString(audioSource, 'transcript', audioPath),
        }
  const passageId = readOptionalString(source, 'passageId', path)

  return {
    id: readString(source, 'id', path),
    title: readString(source, 'title', path),
    instruction: readString(source, 'instruction', path),
    ...(options ? { options } : {}),
    ...(audio ? { audio } : {}),
    ...(passageId !== undefined ? { passageId } : {}),
    questions,
  }
}

function parsePassage(raw: unknown, path: string): ExamPassage {
  const source = asRecord(raw, path)
  const paragraphs = readStringArray(source, 'paragraphs', path)
  if (paragraphs.length === 0) fail(`${path}.paragraphs`, '至少需要一个段落')
  return {
    id: readString(source, 'id', path),
    title: readString(source, 'title', path),
    paragraphs,
  }
}

function parseSection(raw: unknown, path: string): ExamSection {
  const source = asRecord(raw, path)
  const module = readString(source, 'module', path) as ExamModule
  if (!MODULES.includes(module)) fail(`${path}.module`, `不支持分项 ${module}`)
  const durationSeconds = readNumber(source, 'durationSeconds', path)
  if (!Number.isInteger(durationSeconds) || durationSeconds <= 0) fail(`${path}.durationSeconds`, '应为正整数秒')

  const passages = readArray(source, 'passages', path).map((item, index) => parsePassage(item, `${path}.passages[${index}]`))
  const parts = readArray(source, 'parts', path).map((item, index) => parsePart(item, `${path}.parts[${index}]`))
  if (parts.length === 0) fail(`${path}.parts`, '至少需要一个题组')

  return {
    id: readString(source, 'id', path),
    module,
    title: readString(source, 'title', path),
    durationSeconds,
    passages,
    parts,
  }
}

/** 校验分项内的引用与编号：题组唯一、题号连续、passageId 必须存在。 */
function assertSectionIntegrity(section: ExamSection, path: string): void {
  const passageIds = new Set<string>()
  for (const passage of section.passages) {
    if (passageIds.has(passage.id)) fail(path, `文章 id 重复：${passage.id}`)
    passageIds.add(passage.id)
  }

  const partIds = new Set<string>()
  let expectedNumber = 1
  for (const part of section.parts) {
    if (partIds.has(part.id)) fail(path, `题组 id 重复：${part.id}`)
    partIds.add(part.id)
    if (part.passageId && !passageIds.has(part.passageId)) {
      fail(path, `题组 ${part.id} 引用了不存在的文章 ${part.passageId}`)
    }
    for (const question of part.questions) {
      if (question.number !== expectedNumber) {
        fail(path, `题号应连续，期望 ${expectedNumber} 实际 ${question.number}`)
      }
      expectedNumber += 1
    }
  }
}

/** 校验整卷：分项唯一、题目 id 全局唯一、听力必须有音频/原文。 */
export function parseExamPaper(raw: unknown): ExamPaper {
  const source = asRecord(raw, 'paper')
  const paper: ExamPaper = {
    paperId: readString(source, 'paperId', 'paper'),
    version: readNumber(source, 'version', 'paper'),
    title: readString(source, 'title', 'paper'),
    subtitle: readString(source, 'subtitle', 'paper'),
    copyright: readString(source, 'copyright', 'paper'),
    sections: readArray(source, 'sections', 'paper').map((item, index) => parseSection(item, `paper.sections[${index}]`)),
  }
  if (!/^[a-z0-9][a-z0-9-]*$/.test(paper.paperId)) fail('paper.paperId', '只能包含小写字母、数字与连字符')
  if (paper.sections.length === 0) fail('paper.sections', '至少需要一个分项')

  const modules = new Set<ExamModule>()
  const questionIds = new Set<string>()
  paper.sections.forEach((section, index) => {
    if (modules.has(section.module)) fail(`paper.sections[${index}]`, `分项重复：${section.module}`)
    modules.add(section.module)
    assertSectionIntegrity(section, `paper.sections[${index}]`)
    for (const part of section.parts) {
      for (const question of part.questions) {
        if (questionIds.has(question.id)) fail(`paper.sections[${index}]`, `题目 id 重复：${question.id}`)
        questionIds.add(question.id)
      }
    }
  })
  return paper
}
