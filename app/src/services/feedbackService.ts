// 图片帮助度反馈（PRD 3.2 / 7.1）：只追加写入，不覆盖历史；
// 换图后旧反馈按 imageFile 区分，统计口径以当前图片文件名为准。
import { database } from '@/db/database'
import type { ImageFeedback, ImageFeedbackRating } from '@/models/learning'
import { findEntry } from '@/services/entryCatalog'
import { bookIdOfEntry } from '@/services/studyPlanService'

export const feedbackService = {
  async submit(entryId: string, imageFile: string, rating: ImageFeedbackRating): Promise<void> {
    await database.imageFeedback.add({
      id: crypto.randomUUID(),
      entryId,
      imageFile,
      rating,
      createdAt: Date.now(),
    })
  },

  /** 某词条当前图片的全部反馈（含换图前的历史，由调用方按 imageFile 过滤展示）。 */
  async listForEntry(entryId: string): Promise<ImageFeedback[]> {
    return database.imageFeedback.where('entryId').equals(entryId).toArray()
  },

  /** 某词条当前图片已提交的反馈；没有则返回 undefined。 */
  async latestForEntry(entryId: string, imageFile: string): Promise<ImageFeedback | undefined> {
    const all = await this.listForEntry(entryId)
    const forCurrentImage = all.filter((item) => item.imageFile === imageFile)
    return forCurrentImage.sort((a, b) => b.createdAt - a.createdAt)[0]
  },

  /** 帮助度统计：每张图片的 helpful / mismatched 计数；传 bookId 时只统计当前词书。 */
  async statsByImage(bookId?: string): Promise<Record<string, { helpful: number; mismatched: number }>> {
    const all = (await database.imageFeedback.toArray()).filter((item) => {
      if (bookId === undefined) return true
      const entry = findEntry(item.entryId)
      return entry ? bookIdOfEntry(entry) === bookId : false
    })
    const stats: Record<string, { helpful: number; mismatched: number }> = {}
    for (const item of all) {
      const entry = (stats[item.imageFile] ??= { helpful: 0, mismatched: 0 })
      if (item.rating === 'helpful') entry.helpful += 1
      else entry.mismatched += 1
    }
    return stats
  },
}
