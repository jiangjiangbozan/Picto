// 词包内容人工审核（PRD 5.4 审核闭环）：AI 草稿经人工「通过/驳回」后才改变质量状态。
// 审核决定存 IndexedDB（wordReviews），导出为 JSON 后由 scripts/apply-reviews.mjs
// 回写词包静态文件（pack.json / groups/*.json）的 qualityStatus，完成闭环。
import { database } from '@/db/database'
import type { WordReview } from '@/models/learning'
import { getPack } from '@/packs/environment-60'

export type ReviewDecision = 'accepted' | 'rejected'

export interface ReviewStats {
  /** 词包总词条数。 */
  total: number
  /** 待审核：词包仍为 unreviewed 且尚无本地审核决定。 */
  pending: number
  accepted: number
  rejected: number
}

export const qualityService = {
  /** 记录一条审核决定（覆盖同一词条的旧决定，幂等）。 */
  async review(entryId: string, status: ReviewDecision, note?: string): Promise<void> {
    const review: WordReview = { entryId, status, note, reviewedAt: Date.now() }
    await database.wordReviews.put(review)
  },

  async listReviews(): Promise<WordReview[]> {
    return database.wordReviews.toArray()
  },

  /** 审核统计：本地决定优先；无决定时按词包 qualityStatus 归类，unreviewed 记 pending。 */
  async getStats(): Promise<ReviewStats> {
    const [entries, reviews] = await Promise.all([getPack().entries, this.listReviews()])
    const byEntry = new Map(reviews.map((review) => [review.entryId, review]))
    const stats: ReviewStats = { total: entries.length, pending: 0, accepted: 0, rejected: 0 }
    for (const entry of entries) {
      const decision = byEntry.get(entry.id)
      if (decision) {
        stats[decision.status] += 1
      } else if (entry.qualityStatus === 'accepted' || entry.qualityStatus === 'rejected') {
        stats[entry.qualityStatus] += 1
      } else {
        stats.pending += 1
      }
    }
    return stats
  },

  /** 审核决定导出（供 apply-reviews 脚本回写词包文件）。 */
  async exportDecisions(): Promise<{ exportedAt: number; reviews: WordReview[] }> {
    return { exportedAt: Date.now(), reviews: await this.listReviews() }
  },
}
