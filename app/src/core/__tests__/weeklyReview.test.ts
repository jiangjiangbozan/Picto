// 周报复盘单测：目标对比、复习欠账提示、缺失数据的诚实口径。
import { describe, expect, it } from 'vitest'
import { buildWeeklyReview } from '../weeklyReview'

const NOW = 1_800_000_000_000

function base(overrides: Partial<Parameters<typeof buildWeeklyReview>[0]> = {}): Parameters<typeof buildWeeklyReview>[0] {
  return {
    now: NOW,
    newLearned: 30,
    reviewCount: 40,
    examAverage: 6.5,
    typingWpm: 42.5,
    streak: 5,
    dailyGoal: 5,
    ...overrides,
  }
}

describe('buildWeeklyReview', () => {
  it('达标时陈述达到周目标', () => {
    const review = buildWeeklyReview(base({ newLearned: 35 }))
    expect(review.lines[0]).toContain('达到每日 5 个的周目标')
    expect(review.lines[1]).toContain('复习节奏跟得上')
    expect(review.lines.some((line) => line.includes('6.5'))).toBe(true)
    expect(review.lines.some((line) => line.includes('42.5'))).toBe(true)
    expect(review.lines.some((line) => line.includes('连续学习 5 天'))).toBe(true)
  })

  it('未达标时给出差距数字，不加压力措辞', () => {
    const review = buildWeeklyReview(base({ newLearned: 20, reviewCount: 10 }))
    expect(review.lines[0]).toContain('还差 15 个')
    expect(review.lines[1]).toContain('低于新学量')
    expect(review.text).not.toContain('落后')
    expect(review.text).not.toContain('焦虑')
  })

  it('零数据时诚实陈述「没有」，不虚构结论', () => {
    const review = buildWeeklyReview(base({ newLearned: 0, reviewCount: 0, examAverage: null, typingWpm: null, streak: 0 }))
    expect(review.lines[0]).toContain('没有学新词')
    expect(review.lines[1]).toContain('没有任何复习评分')
    expect(review.lines.some((line) => line.includes('没有模考记录'))).toBe(true)
    expect(review.lines.some((line) => line.includes('没有连续学习记录'))).toBe(true)
    expect(review.text).not.toContain('undefined')
    expect(review.text).not.toContain('NaN')
  })

  it('标题含业务时区起止日期（近 7 天窗口）', () => {
    const review = buildWeeklyReview(base())
    expect(review.title).toMatch(/^近 7 天复盘（\d{4}-\d{2}-\d{2} 至 \d{4}-\d{2}-\d{2}）$/)
    expect(review.text.startsWith(review.title)).toBe(true)
  })
})
