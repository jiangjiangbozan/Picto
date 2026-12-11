// 学习会话 UI 状态（PRD 9.1：Pinia 管理页面与学习会话状态）。
// 持久化与业务规则在 services/studyService，本 store 只编排界面状态与调用顺序，
// 不直接修改 SRS 字段（PRD 6.6）。
//
// 多阶段学习（用户需求）：
// 1. 第一遍是记忆卡，学习者自评 忘记/认识/秒懂；
// 2. 后续按设置进入词形辨析、词义辨析、拼写输出，最多合计四遍；
// 3. 复现不在一张卡上连续做完：先过完整轮记忆，再按 stageQueue 轮转，
//    一个词每前进一个阶段就排到队尾，下一次出现至少隔着其他待复现词；
// 4. 任一遍答错立即终止后续复现，最终按“忘记”落 SRS；
// 5. SRS 只在一个单词的整个周期结束时写一次，避免中间步骤污染复习统计。
import { computed, ref, toRaw } from 'vue'
import { defineStore } from 'pinia'
import type {
  Grade,
  ImageFeedbackRating,
  SessionMode,
  StudyCycleState,
  StudySession,
} from '@/models/learning'
import type { Entry } from '@/models/word-pack'
import {
  DEFAULT_STUDY_CYCLE_SETTINGS,
  reinforcementStagesForGrade,
  type ReinforcementStage,
  type StudyCycleSettings,
} from '@/core/studyCycle'
import {
  countCompletedCycles,
  countRemainingCycles,
  createCycleState,
  findPresentationStep,
  type StudyPresentationStage,
} from '@/core/studyPresentation'
import { buildChoiceQuestion, type StudyChoiceQuestion } from '@/core/studyQuestions'
import { feedbackService } from '@/services/feedbackService'
import { allEntries, ensureEntryCatalog, findEntry } from '@/services/entryCatalog'
import { settingsService } from '@/services/settingsService'
import { EmptyQueueError, studyService } from '@/services/studyService'

export type StudyPhase = 'loading' | 'pending-resume' | 'active' | 'empty' | 'finished'
export type StudyStage = StudyPresentationStage

export interface FinishSummary {
  mode: SessionMode
  counts: { again: number; good: number; easy: number }
  againEntries: Entry[]
}

/** 某一遍复现失败后的纠正信息；提交后先展示，用户点“继续”才进入下一个单词。 */
export interface StageFailure {
  stage: ReinforcementStage
  /** 正确答案（词形题/拼写题为 lemma，词义题为中文释义）。 */
  correctAnswer: string
  message: string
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

  /** 多阶段学习设置；进入学习页读取一次，避免每个单词重复读库。 */
  const cycleSettings = ref<StudyCycleSettings>(DEFAULT_STUDY_CYCLE_SETTINGS)
  /** 本次会话中每个词的周期状态；按 queue 顺序初始化，持久化后可恢复。 */
  const cycleStates = ref<StudyCycleState[]>([])
  /** 复现阶段轮转队列；每完成一遍就移到队尾，保证不连续出现。 */
  const stageQueue = ref<string[]>([])
  const stageQuestion = ref<StudyChoiceQuestion | null>(null)
  const stageFailure = ref<StageFailure | null>(null)
  /** 失败后等待用户确认再前进；记录是否为队列最后一张。 */
  const pendingFinish = ref<boolean | null>(null)
  const skippedStages = ref<ReinforcementStage[]>([])

  const currentStep = computed(() => {
    if (isReviewing.value) {
      const entryId = queue.value[cursor.value - 1]?.id
      return entryId ? { entryId, stage: 'memory' as const } : undefined
    }
    return findPresentationStep(cycleStates.value, stageQueue.value)
  })

  const currentCycle = computed(() => {
    const entryId = currentStep.value?.entryId
    return entryId ? cycleStates.value.find((state) => state.entryId === entryId) : undefined
  })

  const currentEntry = computed<Entry | undefined>(() =>
    currentStep.value ? findEntry(currentStep.value.entryId) : undefined,
  )
  const progress = computed(() => ({ done: cursor.value, total: queue.value.length }))
  const remainingCount = computed(() => countRemainingCycles(cycleStates.value))
  const isLastCard = computed(() => queue.value.length > 0 && remainingCount.value <= 1)
  const canGoPrevious = computed(
    () =>
      !isReviewing.value &&
      currentStep.value?.stage === 'memory' &&
      cursor.value > 0 &&
      !busy.value,
  )
  const canPostpone = computed(
    () =>
      !isReviewing.value &&
      currentStep.value?.stage === 'memory' &&
      queue.value.length > 1 &&
      !busy.value,
  )

  /** 当前展示的阶段；记忆阶段没有复现计划，回顾上一张时按记忆卡展示。 */
  const currentStage = computed<StudyStage>(() => currentStep.value?.stage ?? 'memory')
  const memoryGrade = computed<Grade | null>(() => currentCycle.value?.memoryGrade ?? null)
  const reinforcementPlan = computed<ReinforcementStage[]>(
    () => currentCycle.value?.plan ?? [],
  )
  const stageIndex = computed(() => currentCycle.value?.stageIndex ?? 0)
  const stageNumber = computed(() => (currentStage.value === 'memory' ? 1 : stageIndex.value + 2))
  const totalStages = computed(() => 1 + reinforcementPlan.value.length)
  const isMemoryStage = computed(() => isReviewing.value || currentStage.value === 'memory')
  const canChooseStage = computed(
    () =>
      !isReviewing.value &&
      currentStage.value !== 'memory' &&
      (currentStage.value === 'form' || currentStage.value === 'meaning') &&
      stageFailure.value === null &&
      pendingFinish.value === null &&
      !busy.value,
  )
  const canSpellStage = computed(
    () =>
      !isReviewing.value &&
      currentStage.value === 'spelling' &&
      stageFailure.value === null &&
      pendingFinish.value === null &&
      !busy.value,
  )

  /** 进入 /study 时调用：存在未结束会话则提示恢复，否则按请求模式开新会话。 */
  async function init(mode: SessionMode): Promise<void> {
    phase.value = 'loading'
    requestedMode.value = mode
    errorMessage.value = null
    try {
      cycleSettings.value = await settingsService.getStudyCycleSettings()
      await ensureEntryCatalog()
      const openSession = await studyService.getOpenSession()
      if (openSession) {
        resumeCandidate.value = openSession
        phase.value = 'pending-resume'
        return
      }
      await startNewSession(mode)
    } catch (error) {
      errorMessage.value = error instanceof Error ? error.message : String(error)
      phase.value = 'empty'
    }
  }

  async function chooseResume(continueLast: boolean): Promise<void> {
    const candidate = resumeCandidate.value
    if (!candidate) return
    busy.value = true
    errorMessage.value = null
    try {
      resumeCandidate.value = null
      if (continueLast) {
        // Pinia 的 ref 会深度代理对象；IndexedDB 不能克隆 Proxy，这里传原始会话。
        const bundle = await studyService.resumeSession(toRaw(candidate))
        applyBundle(bundle)
        if (countRemainingCycles(cycleStates.value) === 0) {
          await finishCurrentSession(bundle.session.id)
        } else {
          phase.value = 'active'
          await prepareCurrentStep()
        }
      } else {
        await studyService.abandonSession(candidate.id)
        await startNewSession(requestedMode.value)
      }
    } catch (error) {
      errorMessage.value = error instanceof Error ? error.message : String(error)
      phase.value = 'empty'
    } finally {
      busy.value = false
    }
  }

  async function startNewSession(mode: SessionMode): Promise<void> {
    busy.value = true
    errorMessage.value = null
    try {
      const bundle = await studyService.startSession(mode)
      applyBundle(bundle)
      phase.value = 'active'
      await prepareCurrentStep()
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
    if (isReviewing.value || !isMemoryStage.value) return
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

  /** 稍后：当前记忆卡移到队尾（快照同步持久化），记忆顺序重排，周期状态保留。 */
  async function postpone(): Promise<void> {
    const current = currentEntry.value
    const currentSession = session.value
    if (!canPostpone.value || !current || !currentSession) return
    busy.value = true
    errorMessage.value = null
    try {
      await studyService.postpone(currentSession.id, current.id)
      const currentIndex = queue.value.findIndex((entry) => entry.id === current.id)
      if (currentIndex >= 0) {
        const nextQueue = [...queue.value]
        const [moved] = nextQueue.splice(currentIndex, 1)
        if (moved) nextQueue.push(moved)
        queue.value = nextQueue
      }
      const stateIndex = cycleStates.value.findIndex((state) => state.entryId === current.id)
      if (stateIndex >= 0) {
        const nextStates = [...cycleStates.value]
        const [movedState] = nextStates.splice(stateIndex, 1)
        if (movedState) nextStates.push(movedState)
        cycleStates.value = nextStates
      }
      resetTransient()
      await prepareCurrentStep()
    } catch (error) {
      errorMessage.value = error instanceof Error ? error.message : String(error)
    } finally {
      busy.value = false
    }
  }

  /**
   * 提交第一遍记忆评分。
   * Easy 默认不再复现，直接落 SRS；其余评分把复现阶段加入轮转队列，
   * 等整轮记忆结束后才出现，避免同一个词连续出现。
   */
  async function grade(gradeValue: Grade): Promise<void> {
    const state = currentCycle.value
    const currentSession = session.value
    if (
      busy.value ||
      isReviewing.value ||
      !state ||
      !currentSession ||
      !flipped.value ||
      state.memoryGrade !== undefined ||
      state.completed
    ) {
      return
    }
    busy.value = true
    errorMessage.value = null
    try {
      state.memoryGrade = gradeValue
      state.plan = reinforcementStagesForGrade(gradeValue, cycleSettings.value)
      state.stageIndex = 0
      flipped.value = false
      skippedStages.value = []
      if (state.plan.length === 0) {
        await finalizeCycle(state, gradeValue)
        return
      }
      appendStageQueue(state.entryId)
      await persistProgress()
      await prepareCurrentStep()
    } catch (error) {
      errorMessage.value = error instanceof Error ? error.message : String(error)
    } finally {
      busy.value = false
    }
  }

  /** 选择复现选项；答对进入下一遍，答错终止本周期并按 Again 落 SRS。 */
  async function submitChoice(optionIndex: number): Promise<void> {
    const question = stageQuestion.value
    const entry = currentEntry.value
    const state = currentCycle.value
    if (!canChooseStage.value || !question || !entry || !state) return
    if (optionIndex === question.answerIndex) {
      await advanceAfterCorrect()
      return
    }
    await failStage('form', entry.lemma, entry)
  }

  /** 拼写输入判分；大小写、首尾空白不做苛责，逐字比较词形。 */
  async function submitSpelling(answer: string): Promise<void> {
    const entry = currentEntry.value
    const state = currentCycle.value
    if (!canSpellStage.value || !entry || !state) return
    const accepted = [entry.lemma, ...entry.variants].map(normalizeSpelling)
    if (accepted.includes(normalizeSpelling(answer))) {
      await advanceAfterCorrect()
      return
    }
    await failStage('spelling', entry.lemma, entry)
  }

  /**
   * 当前复现答对：推进该词的 stageIndex；还有阶段就把它移到轮转队尾，
   * 让下一次出现隔开其他词；全部阶段完成才写最终 SRS。
   */
  async function advanceAfterCorrect(): Promise<void> {
    const state = currentCycle.value
    if (!state || state.memoryGrade === undefined) return
    busy.value = true
    errorMessage.value = null
    try {
      state.stageIndex += 1
      if (state.stageIndex >= state.plan.length) {
        await finalizeCycle(state, state.memoryGrade)
        return
      }
      rotateStageQueue(state.entryId)
      await persistProgress()
      await prepareCurrentStep()
    } catch (error) {
      errorMessage.value = error instanceof Error ? error.message : String(error)
    } finally {
      busy.value = false
    }
  }

  /**
   * 复现失败：正确项按题型取词形或释义，随后以 Again 结束本周期。
   * `message` 明确告诉学习者“这一遍失败了”，避免把失败误认为已经掌握。
   */
  async function failStage(stage: ReinforcementStage, correctAnswer: string, entry: Entry): Promise<void> {
    const state = currentCycle.value
    if (busy.value || pendingFinish.value !== null || !state) return
    const actualStage = stageQuestion.value?.stage ?? stage
    const answer = actualStage === 'meaning' ? entry.meaningZh : correctAnswer
    state.failed = true
    await finalizeCycle(state, 1, {
      stage: actualStage,
      correctAnswer: answer,
      message: '这一遍答错了，本词将按「忘记」重新安排复习。',
    })
  }

  /**
   * 一个单词的周期结束：只在这里调用 studyService.gradeCycle，保证一次学习只产生一条 SRS 记录。
   * 若带失败信息，先停在纠正面板；用户点继续后才进入下一个词。
   */
  async function finalizeCycle(
    state: StudyCycleState,
    finalGrade: Grade,
    failure?: StageFailure,
  ): Promise<void> {
    const currentSession = session.value
    if (!currentSession) return
    const last = remainingCount.value <= 1
    state.completed = true
    removeFromStageQueue(state.entryId)
    await studyService.gradeCycle(
      currentSession.id,
      state.entryId,
      finalGrade,
      cycleStates.value,
      stageQueue.value,
    )
    cursor.value = countCompletedCycles(cycleStates.value)
    if (failure) {
      if (last) {
        // 最后一张失败时先结束会话：即使用户没点“继续”就离开，也不会留下游标已到末尾、
        // 却仍显示为“进行中”的空会话。
        await studyService.finishSession(currentSession.id)
        stageFailure.value = failure
        pendingFinish.value = true
        return
      }
      stageFailure.value = failure
      pendingFinish.value = false
      await syncFeedbackForCurrent()
      return
    }
    if (last) {
      await finishCurrentSession(currentSession.id)
      return
    }
    resetTransient()
    await prepareCurrentStep()
    await syncFeedbackForCurrent()
  }

  /** 失败纠正面板的“继续”：失败时周期已结束，这里只清面板；最后一张则结束会话。 */
  async function continueAfterFailure(): Promise<void> {
    const currentSession = session.value
    const finish = pendingFinish.value
    if (!currentSession || finish === null) return
    if (finish) {
      await finishCurrentSession(currentSession.id)
      return
    }
    stageFailure.value = null
    pendingFinish.value = null
    await prepareCurrentStep()
    await syncFeedbackForCurrent()
  }

  async function finishCurrentSession(sessionId: string): Promise<void> {
    await studyService.finishSession(sessionId)
    await loadSummary(sessionId)
    phase.value = 'finished'
    resetTransient()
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

  /** 把持久化会话装进界面状态；旧会话缺周期状态时按 cursor 兼容为已完成/待记忆。 */
  function applyBundle(bundle: { session: StudySession; entries: Entry[] }): void {
    session.value = bundle.session
    queue.value = bundle.entries
    cursor.value = Math.min(bundle.session.cursor, bundle.entries.length)
    cycleStates.value = bundle.session.cycleStates
      ? bundle.session.cycleStates.map(cloneCycleState)
      : bundle.entries.map((entry, index) => {
          const state = createCycleState(entry.id)
          if (index < cursor.value) {
            state.completed = true
            state.memoryGrade = 2
          }
          return state
        })
    stageQueue.value = [...(bundle.session.stageQueue ?? [])]
    resetTransient()
    summary.value = null
    isReviewing.value = false
    void syncFeedbackForCurrent()
  }

  /**
   * 当前阶段没有现成题目时跳过该阶段（不是用重复选项凑数）。
   * 若一个词的复现阶段全部被跳过，按第一遍记忆评分结束本周期。
   */
  async function prepareCurrentStep(): Promise<void> {
    stageQuestion.value = null
    skippedStages.value = []
    for (let guard = 0; guard < 8; guard += 1) {
      const step = currentStep.value
      if (!step || step.stage === 'memory' || step.stage === 'spelling') return
      const state = currentCycle.value
      const entry = currentEntry.value
      if (!state || !entry) return
      const question = buildChoiceQuestion(step.stage, entry, allEntries(), cycleSettings.value.choiceCount)
      if (question) {
        stageQuestion.value = question
        return
      }
      skippedStages.value = [...skippedStages.value, step.stage]
      state.stageIndex += 1
      if (state.stageIndex >= state.plan.length) {
        await finalizeCycle(state, state.memoryGrade ?? 2)
        return
      }
      rotateStageQueue(state.entryId)
      await persistProgress()
    }
  }

  async function persistProgress(): Promise<void> {
    const currentSession = session.value
    if (!currentSession) return
    await studyService.saveCycleProgress(currentSession.id, cycleStates.value, stageQueue.value)
  }

  function appendStageQueue(entryId: string): void {
    if (!stageQueue.value.includes(entryId)) {
      stageQueue.value = [...stageQueue.value, entryId]
    }
  }

  function rotateStageQueue(entryId: string): void {
    stageQueue.value = [...stageQueue.value.filter((id) => id !== entryId), entryId]
  }

  function removeFromStageQueue(entryId: string): void {
    stageQueue.value = stageQueue.value.filter((id) => id !== entryId)
  }

  function resetTransient(): void {
    flipped.value = false
    stageQuestion.value = null
    stageFailure.value = null
    pendingFinish.value = null
    skippedStages.value = []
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
    cycleSettings,
    cycleStates,
    stageQueue,
    memoryGrade,
    reinforcementPlan,
    stageIndex,
    stageQuestion,
    stageFailure,
    pendingFinish,
    skippedStages,
    currentStage,
    stageNumber,
    totalStages,
    isMemoryStage,
    canChooseStage,
    canSpellStage,
    init,
    chooseResume,
    flip,
    goPrevious,
    backToCurrent,
    postpone,
    grade,
    submitChoice,
    submitSpelling,
    continueAfterFailure,
    submitImageFeedback,
  }
})

function cloneCycleState(state: StudyCycleState): StudyCycleState {
  return {
    ...state,
    plan: [...state.plan],
  }
}

/** 拼写判分只折叠大小写和空白，不做词形还原；与听写/生词本保持相近口径。 */
function normalizeSpelling(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, ' ')
}
