// 学习会话 UI 状态（PRD 9.1：Pinia 管理页面与学习会话状态）。
// 持久化与业务规则在 services/studyService，本 store 只编排界面状态与调用顺序，
// 不直接修改 SRS 字段（PRD 6.6）。
import { computed, ref, toRaw } from 'vue'
import { defineStore } from 'pinia'
import type { Grade, ImageFeedbackRating, SessionMode, StudySession } from '@/models/learning'
import type { Entry } from '@/models/word-pack'
import { feedbackService } from '@/services/feedbackService'
import { findEntry } from '@/services/entryCatalog'
import { EmptyQueueError, studyService } from '@/services/studyService'

export type StudyPhase = 'loading' | 'pending-resume' | 'active' | 'empty' | 'finished'

export interface FinishSummary {
  mode: SessionMode
  counts: { again: number; good: number; easy: number }
  againEntries: Entry[]
}

export const useStudyStore = defineStore('study', () => {
  const phase = ref<StudyPhase>('loading')
  const session = ref<StudySession | null>(null)
  const queue = ref<Entry[]>([])
  const cursor = ref(0)
  const flipped = ref(false)
  const busy = ref(false)
  const errorMessage = ref<string | null>(null)
  const resumeCandidate = ref<StudySession | null>(null)
  const requestedMode = ref<SessionMode>('mixed')
  const summary = ref<FinishSummary | null>(null)
  /** 当前卡片已提交的图片反馈（无图卡片恒为 null）。 */
  const imageFeedback = ref<ImageFeedbackRating | null>(null)
  /** 回顾上一张：只读展示答案、不重复评分；点击“回到当前题”退出。 */
  const isReviewing = ref(false)

  const currentEntry = computed<Entry | undefined>(() =>
    isReviewing.value ? queue.value[cursor.value - 1] : queue.value[cursor.value],
  )
  const progress = computed(() => ({ done: cursor.value, total: queue.value.length }))
  const isLastCard = computed(() => queue.value.length > 0 && cursor.value >= queue.value.length - 1)
  const canGoPrevious = computed(() => !isReviewing.value && cursor.value > 0 && !busy.value)
  const canPostpone = computed(() => !isReviewing.value && queue.value.length > 1 && !busy.value)

  /** 进入 /study 时调用：存在未结束会话则提示恢复，否则按请求模式开新会话。 */
  async function init(mode: SessionMode): Promise<void> {
    phase.value = 'loading'
    requestedMode.value = mode
    const openSession = await studyService.getOpenSession()
    if (openSession) {
      resumeCandidate.value = openSession
      phase.value = 'pending-resume'
      return
    }
    await startNewSession(mode)
  }

  async function chooseResume(continueLast: boolean): Promise<void> {
    const candidate = resumeCandidate.value
    if (!candidate) return
    resumeCandidate.value = null
    if (continueLast) {
      // Pinia 的 ref 会深度代理对象；IndexedDB 不能克隆 Proxy，这里传原始会话。
      const bundle = await studyService.resumeSession(toRaw(candidate))
      applyBundle(bundle)
      phase.value = 'active'
    } else {
      await studyService.abandonSession(candidate.id)
      await startNewSession(requestedMode.value)
    }
  }

  async function startNewSession(mode: SessionMode): Promise<void> {
    busy.value = true
    errorMessage.value = null
    try {
      const bundle = await studyService.startSession(mode)
      applyBundle(bundle)
      phase.value = 'active'
    } catch (error) {
      if (error instanceof EmptyQueueError) {
        phase.value = 'empty'
      } else {
        errorMessage.value = error instanceof Error ? error.message : String(error)
        phase.value = 'empty'
      }
    } finally {
      busy.value = false
    }
  }

  function flip(): void {
    if (isReviewing.value) return
    flipped.value = !flipped.value
  }

  /** 回顾上一张：切到游标前一张并揭示答案，只读、不可评分。 */
  function goPrevious(): void {
    if (!canGoPrevious.value) return
    isReviewing.value = true
  }

  /** 回到当前题：退出回顾，翻回正面。 */
  function backToCurrent(): void {
    isReviewing.value = false
    flipped.value = false
  }

  /** 稍后：当前卡移到队尾（快照同步持久化），游标不变，正面重来。 */
  async function postpone(): Promise<void> {
    const current = currentEntry.value
    const currentSession = session.value
    if (!canPostpone.value || !current || !currentSession) return
    busy.value = true
    errorMessage.value = null
    try {
      await studyService.postpone(currentSession.id, current.id)
      queue.value = [...queue.value.slice(0, cursor.value), ...queue.value.slice(cursor.value + 1), current]
      flipped.value = false
    } catch (error) {
      errorMessage.value = error instanceof Error ? error.message : String(error)
    } finally {
      busy.value = false
    }
  }

  async function grade(grade: Grade): Promise<void> {
    const current = currentEntry.value
    const currentSession = session.value
    if (busy.value || isReviewing.value || !current || !currentSession || !flipped.value) return
    busy.value = true
    errorMessage.value = null
    try {
      await studyService.grade(currentSession.id, current.id, grade)
      flipped.value = false
      if (isLastCard.value) {
        await studyService.finishSession(currentSession.id)
        await loadSummary(currentSession.id)
        phase.value = 'finished'
      } else {
        cursor.value += 1
        await syncFeedbackForCurrent()
      }
    } catch (error) {
      errorMessage.value = error instanceof Error ? error.message : String(error)
    } finally {
      busy.value = false
    }
  }

  async function loadSummary(sessionId: string): Promise<void> {
    const finished = await studyService.getSession(sessionId)
    if (!finished) return
    const logs = await studyService.getSessionReviewLogs(sessionId)
    const againEntryIds = [...new Set(logs.filter((log) => log.grade === 1).map((log) => log.entryId))]
    const againEntries = againEntryIds
      .map((entryId) => findEntry(entryId))
      .filter((entry): entry is Entry => entry !== undefined)
    summary.value = { mode: finished.mode, counts: { ...finished.gradeCounts }, againEntries }
  }

  function applyBundle(bundle: { session: StudySession; entries: Entry[] }): void {
    session.value = bundle.session
    queue.value = bundle.entries
    cursor.value = Math.min(bundle.session.cursor, bundle.entries.length)
    flipped.value = false
    isReviewing.value = false
    summary.value = null
    syncFeedbackForCurrent()
  }

  /** 读取当前卡片已提交的图片反馈；无图卡片保持 null。 */
  async function syncFeedbackForCurrent(): Promise<void> {
    const entry = currentEntry.value
    if (!entry?.imageFile) {
      imageFeedback.value = null
      return
    }
    const latest = await feedbackService.latestForEntry(entry.id, entry.imageFile)
    imageFeedback.value = latest?.rating ?? null
  }

  /** 提交当前卡片的图片反馈（有帮助 / 不贴切），同一词条可重复提交、以最新为准。 */
  async function submitImageFeedback(rating: ImageFeedbackRating): Promise<void> {
    const entry = currentEntry.value
    if (!entry?.imageFile || busy.value) return
    try {
      await feedbackService.submit(entry.id, entry.imageFile, rating)
      imageFeedback.value = rating
    } catch (error) {
      errorMessage.value = error instanceof Error ? error.message : String(error)
    }
  }

  return {
    phase,
    session,
    queue,
    cursor,
    flipped,
    busy,
    errorMessage,
    resumeCandidate,
    requestedMode,
    summary,
    imageFeedback,
    currentEntry,
    progress,
    isLastCard,
    isReviewing,
    canGoPrevious,
    canPostpone,
    init,
    chooseResume,
    flip,
    goPrevious,
    backToCurrent,
    postpone,
    grade,
    submitImageFeedback,
  }
})
