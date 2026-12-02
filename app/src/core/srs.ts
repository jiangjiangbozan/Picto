// SimpleSrsV1：项目自定义的简化三档间隔重复调度（PRD 6.2），不宣称是 SM-2 或 Anki 算法。
// 本模块是唯一的调度计算入口，保持纯函数（不读写任何外部状态），
// UI 组件与持久化层都不得直接修改 SRS 字段。
//
// 规则摘要：
// - Again：回 learning，10 分钟后重试，lapses+1，easeFactor-0.2；
//   learning 状态重复 Again 一律再顺延 10 分钟，不做更短间隔递减（行为可预测）。
// - Good：新卡/学习卡 1 天；复习卡上次间隔为 1 天则 3 天，否则 intervalDays × easeFactor。
// - Easy：新卡/学习卡 3 天；复习卡 intervalDays × easeFactor × 1.3。
// - easeFactor 初始 2.5，范围 1.3–2.8；普通复习间隔四舍五入到整天，上限 180 天。
import type { Card, Grade } from '@/models/learning'

export const TEN_MINUTES_MS = 10 * 60 * 1000
export const DAY_MS = 86_400_000
export const INITIAL_EASE_FACTOR = 2.5
export const MIN_EASE_FACTOR = 1.3
export const MAX_EASE_FACTOR = 2.8
export const MAX_INTERVAL_DAYS = 180
const NEW_CARD_GOOD_INTERVAL_DAYS = 1
const NEW_CARD_EASY_INTERVAL_DAYS = 3
const SECOND_INTERVAL_DAYS = 3
const EASY_MULTIPLIER = 1.3
const AGAIN_EASE_PENALTY = 0.2

export interface ScheduledResult {
  card: Card
  nextDueAt: number
  nextIntervalDays: number
}

/** 计算一张卡评分后的新状态与下次到期时间；now 为评分时刻的 UTC 毫秒。 */
export function schedule(card: Card, grade: Grade, now: number): ScheduledResult {
  const base: Card = {
    ...card,
    reps: card.reps + 1,
    lastGrade: grade,
    lastReviewedAt: now,
    updatedAt: now,
  }

  if (grade === 1) {
    const intervalDays = 0
    const dueAt = now + TEN_MINUTES_MS
    return {
      card: {
        ...base,
        state: 'learning',
        dueAt,
        intervalDays,
        lapses: card.lapses + 1,
        easeFactor: clampEaseFactor(card.easeFactor - AGAIN_EASE_PENALTY),
      },
      nextDueAt: dueAt,
      nextIntervalDays: intervalDays,
    }
  }

  const intervalDays = computeReviewIntervalDays(card, grade)
  const dueAt = now + intervalDays * DAY_MS
  return {
    card: {
      ...base,
      state: 'review',
      dueAt,
      intervalDays,
      easeFactor: card.easeFactor,
    },
    nextDueAt: dueAt,
    nextIntervalDays: intervalDays,
  }
}

/** 新卡未入过队时的初始 Card（state=new，dueAt=0）。 */
export function createNewCard(entryId: string, now: number): Card {
  return {
    entryId,
    state: 'new',
    dueAt: 0,
    intervalDays: 0,
    easeFactor: INITIAL_EASE_FACTOR,
    reps: 0,
    lapses: 0,
    schedulerVersion: 'simple-srs-v1',
    updatedAt: now,
  }
}

function computeReviewIntervalDays(card: Card, grade: Grade): number {
  const isNewish = card.state !== 'review'
  if (grade === 2) {
    if (isNewish) return NEW_CARD_GOOD_INTERVAL_DAYS
    if (card.intervalDays === 1) return SECOND_INTERVAL_DAYS
    return clampIntervalDays(Math.round(card.intervalDays * card.easeFactor))
  }
  // grade === 3（Easy）
  if (isNewish) return NEW_CARD_EASY_INTERVAL_DAYS
  return clampIntervalDays(Math.round(card.intervalDays * card.easeFactor * EASY_MULTIPLIER))
}

/** 复习间隔至少 1 天，上限 180 天；短学习步骤的 10 分钟由 Again 分支单独处理。 */
function clampIntervalDays(days: number): number {
  return Math.min(MAX_INTERVAL_DAYS, Math.max(1, days))
}

function clampEaseFactor(value: number): number {
  return Math.min(MAX_EASE_FACTOR, Math.max(MIN_EASE_FACTOR, value))
}
