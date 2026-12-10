// 套题入口：列表页读 manifest 元信息，进入答题页时才按需加载完整 JSON（Vite 会切出独立分包）。
import type { ExamPaper } from '@/models/exam'
import { examPackManifest, type ExamPackSummary } from './manifest'
import { parseExamPaper } from './parse'

const packLoaders = import.meta.glob<unknown>('./*.json', { import: 'default' })

export { parseExamPaper } from './parse'
export type { ExamPackSummary } from './manifest'

/** 内置套题清单元信息（同步可用，列表页无需加载题目）。 */
export const EXAM_PACKS: ExamPackSummary[] = examPackManifest

export function listExamPacks(): ExamPackSummary[] {
  return EXAM_PACKS
}

export function findExamPack(paperId: string): ExamPackSummary | undefined {
  return EXAM_PACKS.find((pack) => pack.paperId === paperId)
}

/** 按需加载并校验内置套题；未登记或文件缺失时抛错，由页面提示。 */
export async function loadExamPack(paperId: string): Promise<ExamPaper> {
  const summary = findExamPack(paperId)
  if (!summary) throw new Error(`未找到套题 ${paperId}`)
  const loader = packLoaders[`./${summary.file}`]
  if (!loader) throw new Error(`套题文件缺失：${summary.file}`)
  const raw = await loader()
  const paper = parseExamPaper(raw)
  if (paper.paperId !== summary.paperId) {
    throw new Error(`套题 ${summary.file} 的 paperId 与清单登记不一致`)
  }
  return paper
}
