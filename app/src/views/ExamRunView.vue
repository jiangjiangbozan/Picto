<script setup lang="ts">
// 机考作答页：分项倒计时、听力播放控制、阅读左右分屏、写作字数统计、底部答题卡导航。
// 作答过程实时落库（examAttempts），刷新或离开后可恢复；交卷后写入成绩单快照并跳转报告页。
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { onBeforeRouteLeave, useRoute, useRouter } from 'vue-router'
import { ElButton, ElDrawer, ElMessage, ElMessageBox, ElOption, ElSelect, ElTag } from 'element-plus'
import type { ExamAttempt, ExamAttemptMode, ExamModule, ExamPaper, ExamSection } from '@/models/exam'
import {
  EXAM_MODULE_LABELS,
  countWords,
  flattenSection,
  formatDuration,
  isScoredModule,
} from '@/core/exam'
import { examService } from '@/services/examService'
import { notebookService } from '@/services/notebookService'
import {
  DEFAULT_EXAM_FONT_SIZE,
  MAX_EXAM_FONT_SIZE,
  MIN_EXAM_FONT_SIZE,
  settingsService,
} from '@/services/settingsService'
import { collectNotebookWords } from '@/core/highlight'
import { runWhenIdle } from '@/utils/idle'
import { useExamAudio } from '@/composables/useExamAudio'
import { useTextSelectionLookup } from '@/composables/useTextSelectionLookup'
import ExamRunHeader from '@/components/exam/ExamRunHeader.vue'
import ExamAnswerSheet from '@/components/exam/ExamAnswerSheet.vue'
import ExamPassagePanel from '@/components/exam/ExamPassagePanel.vue'
import ExamQuestionCard from '@/components/exam/ExamQuestionCard.vue'
import ExamSpeakingCard from '@/components/exam/ExamSpeakingCard.vue'
import EssayWorkArea from '@/components/exam/EssayWorkArea.vue'
import SelectionLookupCard from '@/components/SelectionLookupCard.vue'

const props = defineProps<{ paperId: string }>()
const route = useRoute()
const router = useRouter()
/** 从列表页带 ?mode=full 进入整场模考；缺省为分项练习。 */
const runMode = computed<ExamAttemptMode>(() => (route.query.mode === 'full' ? 'full' : 'section'))

// 套题是只读静态数据，用 shallowRef 避免把整卷变成响应式代理，也避免入库时 Proxy 无法克隆。
const paper = shallowRef<ExamPaper | null>(null)
const attempt = ref<ExamAttempt | null>(null)
const loading = ref(true)
const error = ref('')
const submitting = ref(false)
const sheetVisible = ref(false)
const activePartIndex = ref(0)
const activeQuestionId = ref('')
/** 正文号（px）：用户在作答页自由调节并持久化，作用于阅读/题干/听力原文。 */
const examFontSize = ref(DEFAULT_EXAM_FONT_SIZE)
// 答题卡标记属于页面内 UI 状态，不写入 attempt，避免影响既有答案与落库行为。
const flaggedQuestions = ref<string[]>([])
let tickHandle = 0
let saveTimer = 0
let tickCount = 0

const sections = computed<ExamSection[]>(() => paper.value?.sections ?? [])
const activeModule = computed<ExamModule | undefined>(() => attempt.value?.currentModule)
const activeSection = computed<ExamSection | undefined>(() =>
  sections.value.find((section) => section.module === activeModule.value),
)
const currentPart = computed(() => activeSection.value?.parts[activePartIndex.value])
const {
  audioState,
  audioRate,
  showTranscript,
  audioUrl,
  audioFileFailed,
  playLabel,
  hasRealAudio,
  toggleAudio,
  stopAudio,
  onAudioError,
} = useExamAudio(currentPart)
const {
  lookup,
  busy: lookupBusy,
  lookupSelection,
  addLookupToNotebook,
  closeLookup,
} = useTextSelectionLookup()
const flatQuestions = computed(() => (activeSection.value ? flattenSection(activeSection.value) : []))
// 答题卡按 Part 分组，供底部导航与抽屉复用。
const sheetGroups = computed(() => {
  const groups: Array<{
    id: string
    label: string
    questions: Array<{ id: string; number: number }>
  }> = []
  for (const item of flatQuestions.value) {
    let group = groups.find((entry) => entry.id === item.partId)
    if (!group) {
      group = { id: item.partId, label: item.partTitle, questions: [] }
      groups.push(group)
    }
    group.questions.push({ id: item.question.id, number: item.question.number })
  }
  return groups
})
const activePassage = computed(() => {
  const part = currentPart.value
  if (!part?.passageId) return null
  return activeSection.value?.passages.find((passage) => passage.id === part.passageId) ?? null
})
const answeredInSection = computed(
  () => flatQuestions.value.filter((item) => (attempt.value?.answers[item.question.id] ?? '').trim()).length,
)
const remainingMs = computed(() => {
  const module = activeModule.value
  if (!module) return 0
  return attempt.value?.sections[module]?.remainingMs ?? 0
})
const timeText = computed(() => formatDuration(remainingMs.value))
const timeUrgent = computed(() => remainingMs.value <= 5 * 60 * 1000)
const isLastModule = computed(() => {
  const module = activeModule.value
  if (!module) return true
  return examService.nextModuleOf(paper.value ?? emptyPaper(), module) === null
})
/** 整场模考标记由作答记录携带：刷新后续考仍是整场，不会被当成可自由切换的分项练习。 */
const isFullMode = computed(() => attempt.value?.mode === 'full')
/** 整场模式只开放当前分项；已完成与未开始的分项都不可点。 */
function isModuleLocked(module: ExamModule): boolean {
  if (!isFullMode.value || !attempt.value) return false
  return module !== attempt.value.currentModule
}
const writingWords = computed(() => {
  const section = activeSection.value
  if (!section || section.module !== 'writing') return 0
  return flattenSection(section).reduce(
    (sum, item) => sum + countWords(attempt.value?.answers[item.question.id] ?? ''),
    0,
  )
})
/** 写作 Task 序号：按本分项内 essay 题的顺序编号，决定 overview / 立场句的检查口径。 */
const essayQuestionIds = computed(() =>
  flatQuestions.value.filter((item) => item.question.kind === 'essay').map((item) => item.question.id),
)

function essayTaskIndex(questionId: string): 1 | 2 {
  return essayQuestionIds.value.indexOf(questionId) === 1 ? 2 : 1
}

function emptyPaper(): ExamPaper {
  return { paperId: '', version: 0, title: '', subtitle: '', copyright: '', sections: [] }
}

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    const loaded = await examService.loadPaper(props.paperId)
    paper.value = loaded
    const mode = runMode.value
    const resumable = await examService.findResumableAttempt(props.paperId, mode)
    attempt.value = resumable ?? examService.createAttempt(loaded, Date.now(), mode)
    activePartIndex.value = 0
    selectFirstQuestion()
  } catch (err) {
    error.value = err instanceof Error ? err.message : '套题加载失败'
  } finally {
    loading.value = false
  }
}

function selectFirstQuestion(): void {
  const first = flatQuestions.value[0]
  activeQuestionId.value = first?.question.id ?? ''
}

function answerOf(questionId: string): string {
  return attempt.value?.answers[questionId] ?? ''
}

function updateAnswer(questionId: string, value: string): void {
  if (!attempt.value) return
  attempt.value.answers[questionId] = value
  // 逐题作答时间元数据（时间诊断数据源）：首次作答时刻 + 最后修改时刻。
  // 旧记录恢复作答时 answerMeta 可能为 undefined，此处惰性初始化，不影响既有字段。
  const now = Date.now()
  if (!attempt.value.answerMeta) attempt.value.answerMeta = {}
  const previous = attempt.value.answerMeta[questionId]
  attempt.value.answerMeta[questionId] = {
    answeredAt: previous?.answeredAt ?? now,
    updatedAt: now,
  }
}

// 生词高亮词集（P2）：生词本原文归一后的词集合；空集时阅读面板走纯文本路径。
const notebookWords = ref(new Set<string>())

function rubricChecksOf(questionId: string): Record<string, boolean> | undefined {
  return attempt.value?.rubric?.[questionId]?.checks
}

/** 自评落库（写作区组件上抛勾选结果）；essayDrafts/rubric 都是 attempt 的 JSON 字段，随作答一起保存。 */
function saveRubric(questionId: string, checks: Record<string, boolean>): void {
  const record = attempt.value
  if (!record) return
  if (!record.rubric) record.rubric = {}
  record.rubric[questionId] = { checks, ratedAt: Date.now() }
  schedulePersist()
}

// 写作多稿迭代（P3）：把当前正文存成一稿快照（词数 + 时刻），支持「写→评→改」；
// 存稿不改写作答正文，只追加历史。
function saveEssayDraft(questionId: string): void {
  const record = attempt.value
  if (!record) return
  const text = record.answers[questionId] ?? ''
  if (text.trim().length === 0) {
    ElMessage.warning('先写点内容再存稿')
    return
  }
  if (!record.essayDrafts) record.essayDrafts = {}
  const drafts = record.essayDrafts[questionId] ?? []
  const words = countWords(text)
  drafts.push({ text, words, savedAt: Date.now() })
  record.essayDrafts[questionId] = drafts
  schedulePersist()
  ElMessage.success(`已存第 ${drafts.length} 稿（${words} 词）`)
}

function draftCount(questionId: string): number {
  return attempt.value?.essayDrafts?.[questionId]?.length ?? 0
}

function tick(): void {
  const record = attempt.value
  const module = record?.currentModule
  if (!record || !module) return
  const progress = record.sections[module]
  if (!progress || progress.remainingMs <= 0) return
  progress.remainingMs = Math.max(0, progress.remainingMs - 1000)
  tickCount += 1
  if (tickCount % 15 === 0) void persist()
  if (progress.remainingMs === 0) void finishSection(true)
}

function startTimer(): void {
  stopTimer()
  tickHandle = window.setInterval(tick, 1000)
}

function stopTimer(): void {
  if (tickHandle) {
    window.clearInterval(tickHandle)
    tickHandle = 0
  }
}

async function persist(): Promise<void> {
  const record = attempt.value
  if (!record || record.status === 'submitted') return
  try {
    const saved = await examService.saveAttempt(record)
    if (attempt.value) attempt.value.updatedAt = saved.updatedAt
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : '作答保存失败')
  }
}

function schedulePersist(): void {
  if (saveTimer) window.clearTimeout(saveTimer)
  saveTimer = window.setTimeout(() => {
    saveTimer = 0
    void persist()
  }, 600)
}

function switchModule(module: ExamModule): void {
  const record = attempt.value
  const section = sections.value.find((item) => item.module === module)
  if (!record || !section) return
  if (isFullMode.value && module !== record.currentModule) {
    ElMessage.warning('整场模考按听力 → 阅读 → 写作 → 口语单向进行，不能在分项之间来回切换')
    return
  }
  stopAudio()
  record.currentModule = module
  activePartIndex.value = 0
  selectFirstQuestion()
  showTranscript.value = false
  void persist()
}

/** 结束当前分项并进入下一分项；auto 为计时归零触发的自动切换。 */
async function finishSection(auto: boolean): Promise<void> {
  const record = attempt.value
  const section = activeSection.value
  if (!record || !section) return
  const progress = record.sections[section.module]
  if (progress && !progress.finishedAt) {
    progress.finishedAt = Date.now()
    progress.spentMs = section.durationSeconds * 1000 - progress.remainingMs
  }
  await persist()
  const next = examService.nextModuleOf(paper.value ?? emptyPaper(), section.module)
  if (!next) {
    await submit(true)
    return
  }
  if (auto) {
    ElMessage.warning(`${EXAM_MODULE_LABELS[section.module]} 时间到，已切换到 ${EXAM_MODULE_LABELS[next]}`)
  }
  switchModule(next)
}

/** 把当前进度按「此刻交卷」落库：补齐未结束分项的用时，写成绩单快照。 */
async function finalizeAttempt(): Promise<ExamAttempt | null> {
  const record = attempt.value
  const exam = paper.value
  if (!record || !exam) return null
  stopTimer()
  stopAudio()
  for (const section of exam.sections) {
    const progress = record.sections[section.module]
    if (progress && !progress.finishedAt) {
      progress.finishedAt = Date.now()
      progress.spentMs = section.durationSeconds * 1000 - progress.remainingMs
    }
  }
  const saved = await examService.submitAttempt(record, exam, Date.now())
  // 交卷后把内存态同步为 submitted：否则路由离开守卫会把已交卷的整场模考再拦一次。
  attempt.value = saved
  return saved
}

async function submit(auto: boolean): Promise<void> {
  const record = attempt.value
  if (!record || !paper.value || submitting.value) return
  if (!auto) {
    const unanswered = flatQuestions.value.length - answeredInSection.value
    try {
      await ElMessageBox.confirm(
        `本分项还有 ${unanswered} 题未作答。交卷后不能修改答案，是否确认交卷？`,
        '确认交卷',
        { confirmButtonText: '交卷', cancelButtonText: '继续作答', type: 'warning' },
      )
    } catch {
      return
    }
  }
  submitting.value = true
  try {
    const saved = await finalizeAttempt()
    if (!saved) return
    await router.push(`/exam/report/${saved.id}`)
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : '交卷失败')
  } finally {
    submitting.value = false
  }
}

/** 底部主按钮：分项模式沿用「下一分项 / 交卷」，整场模式提交本分项前先确认。 */
async function onAdvance(): Promise<void> {
  if (isLastModule.value) {
    await submit(false)
    return
  }
  if (!isFullMode.value) {
    await finishSection(false)
    return
  }
  const unanswered = flatQuestions.value.length - answeredInSection.value
  try {
    await ElMessageBox.confirm(
      `本分项还有 ${unanswered} 题未作答。整场模考提交后进入下一分项，不能返回，是否继续？`,
      '提交本分项',
      { confirmButtonText: '提交并继续', cancelButtonText: '继续作答', type: 'warning' },
    )
  } catch {
    return
  }
  await finishSection(false)
}

function selectPart(index: number): void {
  activePartIndex.value = index
  stopAudio()
  showTranscript.value = false
  selectFirstQuestion()
}

function toggleFlag(questionId: string): void {
  flaggedQuestions.value = flaggedQuestions.value.includes(questionId)
    ? flaggedQuestions.value.filter((id) => id !== questionId)
    : [...flaggedQuestions.value, questionId]
}

function selectQuestion(questionId: string): void {
  const index = flatQuestions.value.findIndex((item) => item.question.id === questionId)
  if (index < 0) return
  const target = flatQuestions.value[index]
  if (!target) return
  const partIndex = activeSection.value?.parts.findIndex((part) => part.id === target.partId) ?? -1
  if (partIndex >= 0 && partIndex !== activePartIndex.value) {
    activePartIndex.value = partIndex
    stopAudio()
  }
  activeQuestionId.value = questionId
  sheetVisible.value = false
  void nextTick(() => {
    document.getElementById(`exam-q-${questionId}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  })
}

function onBeforeUnload(event: BeforeUnloadEvent): void {
  void persist()
  // 整场模考的计时不因切后台而暂停，离开页面按真实考试处理：交给浏览器弹原生确认。
  if (isFullMode.value && attempt.value?.status === 'in-progress') {
    event.preventDefault()
    event.returnValue = ''
  }
}

/**
 * 整场模考离开守卫：真实考试不能中途退场，因此离开即按当前进度交卷。
 * 这里只处理「还没交卷」的情况；交卷后的路由跳转（成绩单）直接放行。
 */
onBeforeRouteLeave(async () => {
  const record = attempt.value
  if (!record || record.mode !== 'full' || record.status === 'submitted') return true
  try {
    await ElMessageBox.confirm(
      '整场模考中途离开会立即按当前进度交卷，之后不能继续作答。',
      '离开整场模考',
      { confirmButtonText: '交卷并离开', cancelButtonText: '继续作答', type: 'warning' },
    )
  } catch {
    return false
  }
  try {
    await finalizeAttempt()
    return true
  } catch (err) {
    ElMessage.error(err instanceof Error ? err.message : '交卷失败，已留在当前页')
    return false
  }
})

watch(
  () => attempt.value?.answers,
  () => schedulePersist(),
  { deep: true },
)

/** 字号调节：立即生效并写入偏好，范围 12–24px。 */
async function changeFontSize(delta: number): Promise<void> {
  const next = Math.min(MAX_EXAM_FONT_SIZE, Math.max(MIN_EXAM_FONT_SIZE, examFontSize.value + delta))
  if (next === examFontSize.value) return
  examFontSize.value = next
  await settingsService.setExamFontSize(next)
}

async function resetFontSize(): Promise<void> {
  examFontSize.value = DEFAULT_EXAM_FONT_SIZE
  await settingsService.setExamFontSize(DEFAULT_EXAM_FONT_SIZE)
}

onMounted(async () => {
  examFontSize.value = await settingsService.getExamFontSize()
  await load()
  startTimer()
  window.addEventListener('beforeunload', onBeforeUnload)
  // 生词高亮（P2）：挂载后空闲时拉生词本词集，正文里命中记过的词会标出；失败不影响作答。
  runWhenIdle(() => {
    void notebookService
      .list()
      .then((entries) => {
        notebookWords.value = collectNotebookWords(entries.map((entry) => entry.originalText))
      })
      .catch((error: unknown) => console.warn('生词高亮词集加载失败：', error))
  })
})

onBeforeUnmount(() => {
  stopTimer()
  stopAudio()
  window.removeEventListener('beforeunload', onBeforeUnload)
  if (saveTimer) window.clearTimeout(saveTimer)
  void persist()
})
</script>

<template>
  <div class="space-y-4 pb-32 md:pb-24" :style="{ '--exam-font-size': `${examFontSize}px` }">
    <ExamRunHeader
      :title="paper?.title ?? '雅思机考模拟'"
      :copyright="paper?.copyright ?? ''"
      :full-mode="isFullMode"
      :module-label="activeModule ? EXAM_MODULE_LABELS[activeModule] : ''"
      :time-text="timeText"
      :time-urgent="timeUrgent"
      @back="router.push('/exam')"
    />

    <p v-if="loading" class="text-sm text-muted">正在加载套题…</p>
    <div v-else-if="error" class="rounded-card border border-border bg-surface p-4 text-sm text-danger shadow-card">
      {{ error }}
      <ElButton text size="small" @click="router.push('/exam')">返回列表</ElButton>
    </div>

    <template v-else-if="paper && attempt && activeSection">
      <!-- 分项导航：胶囊 tab + 各自分项剩余时间 -->
      <div class="flex flex-wrap items-center gap-2">
        <ElTag v-if="isFullMode" type="warning" size="small">整场模考 · 单向推进</ElTag>
        <button
          v-for="section in sections"
          :key="section.module"
          type="button"
          class="flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-medium transition-all duration-200"
          :class="
            section.module === activeModule
              ? 'border-primary-fill bg-primary-fill text-on-primary shadow-card'
              : isModuleLocked(section.module)
                ? 'cursor-not-allowed border-border bg-surface-muted text-muted opacity-60'
                : 'border-border bg-surface text-muted hover:border-primary hover:text-text'
          "
          :disabled="isModuleLocked(section.module)"
          @click="switchModule(section.module)"
        >
          {{ EXAM_MODULE_LABELS[section.module] }}
          <span
            class="rounded-full px-2 py-0.5 font-mono text-xs tabular-nums"
            :class="section.module === activeModule ? 'bg-white/20' : 'bg-surface-muted'"
          >
            {{ formatDuration(attempt.sections[section.module]?.remainingMs ?? 0) }}
          </span>
        </button>
      </div>

      <div class="flex flex-wrap items-center gap-2 text-xs text-muted">
        <span>文字大小</span>
        <ElButton size="small" :disabled="examFontSize <= MIN_EXAM_FONT_SIZE" @click="changeFontSize(-1)">A-</ElButton>
        <span class="tabular-nums text-text">{{ examFontSize }}px</span>
        <ElButton size="small" :disabled="examFontSize >= MAX_EXAM_FONT_SIZE" @click="changeFontSize(1)">A+</ElButton>
        <ElButton text size="small" @click="resetFontSize">重置</ElButton>
      </div>

      <div class="flex flex-wrap gap-2">
        <button
          v-for="(part, index) in activeSection.parts"
          :key="part.id"
          type="button"
          class="rounded-full px-3 py-1.5 text-xs font-medium transition-colors duration-200"
          :class="index === activePartIndex ? 'bg-primary-fill text-on-primary' : 'bg-surface-muted text-muted hover:text-text'"
          @click="selectPart(index)"
        >
          {{ part.title }}
        </button>
      </div>

      <div class="grid gap-4" :class="activePassage ? 'lg:grid-cols-2' : ''">
        <div
          v-if="activePassage"
          class="lg:sticky lg:top-[4.5rem] lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto"
          @mouseup="lookupSelection"
        >
          <ExamPassagePanel :passage="activePassage" :highlight-words="notebookWords" />
        </div>

        <div class="space-y-4">
          <div v-if="currentPart?.audio" class="rounded-card border border-border bg-surface p-4 shadow-card">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p class="text-sm font-semibold text-text">{{ currentPart.title }} 音轨</p>
                <p class="text-xs text-muted">
                  {{
                    hasRealAudio
                      ? '按真实机考播放音频，可暂停与继续'
                      : audioFileFailed
                        ? '音频文件加载失败，已切换到浏览器语音朗读原文'
                        : '未绑定音频，暂用浏览器语音朗读原文；建议回套题列表绑定资料库里的本地音频'
                  }}
                </p>
              </div>
              <ElSelect v-model="audioRate" size="small" class="w-24" :disabled="audioState === 'playing'">
                <ElOption label="0.8x" value="0.8" />
                <ElOption label="0.9x" value="0.9" />
                <ElOption label="1.0x" value="1" />
              </ElSelect>
            </div>
            <audio
              v-if="hasRealAudio"
              class="mt-3 w-full"
              controls
              :src="currentPart.audio.file ?? audioUrl"
              @error="onAudioError"
            />
            <div v-else class="mt-3 flex flex-wrap gap-2">
              <ElButton type="primary" size="small" @click="toggleAudio">{{ playLabel }}</ElButton>
              <ElButton v-if="audioState !== 'idle'" size="small" @click="stopAudio">停止</ElButton>
              <ElButton text size="small" @click="showTranscript = !showTranscript">
                {{ showTranscript ? '隐藏听力原文' : '查看听力原文' }}
              </ElButton>
            </div>
            <div
              v-if="showTranscript && !hasRealAudio"
              class="exam-text-sm mt-3 max-h-48 overflow-y-auto whitespace-pre-line rounded-control bg-surface-muted p-3 text-muted"
            >
              {{ currentPart.audio.transcript }}
            </div>
          </div>

          <div v-if="currentPart" class="rounded-card border border-border bg-surface px-4 py-3 shadow-card">
            <p class="exam-text font-medium text-text">{{ currentPart.instruction }}</p>
            <p v-if="activeSection.module === 'writing'" class="mt-1 text-xs text-muted">
              当前写作总词数：<span class="font-mono font-semibold text-primary">{{ writingWords }}</span> 词 · 写作不自动评分，仅记录作答
            </p>
            <p v-if="activeSection.module === 'speaking'" class="mt-1 text-xs text-muted">
              口语仅记录作答要点，不自动评分；建议按 Part 顺序练习。
            </p>
          </div>

          <div
            v-for="item in currentPart?.questions ?? []"
            :id="`exam-q-${item.id}`"
            :key="item.id"
            class="scroll-mt-20"
          >
            <ExamSpeakingCard
              v-if="activeSection.module === 'speaking'"
              :question="item"
              :attempt-id="attempt.id"
              :response="answerOf(item.id)"
              @update:response="(value: string) => updateAnswer(item.id, value)"
            />
            <template v-else>
              <!-- 写作题：配图 + 题卡 + 体检 + 自评 + 存稿整体组件化（行为不变，只搬渲染） -->
              <EssayWorkArea
                v-if="item.kind === 'essay'"
                :question="item"
                :task-index="essayTaskIndex(item.id)"
                :response="answerOf(item.id)"
                :draft-count="draftCount(item.id)"
                :rubric-checks="rubricChecksOf(item.id)"
                @update:response="(value: string) => updateAnswer(item.id, value)"
                @save-rubric="(checks: Record<string, boolean>) => saveRubric(item.id, checks)"
                @save-draft="saveEssayDraft(item.id)"
              />
              <ExamQuestionCard
                v-else
                :question="item"
                :part-options="currentPart?.options"
                :response="answerOf(item.id)"
                @update:response="(value: string) => updateAnswer(item.id, value)"
              />
            </template>
          </div>
        </div>
      </div>

      <div
        class="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-surface/90 px-3 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] shadow-float backdrop-blur-md md:px-4"
        style="-webkit-backdrop-filter: blur(12px)"
      >
        <div class="mx-auto flex w-full max-w-6xl items-center gap-2 md:gap-3">
          <span class="shrink-0 text-xs text-muted">
            <span class="hidden sm:inline">已答 </span><span class="font-mono font-semibold text-primary">{{ answeredInSection }}</span> / {{ flatQuestions.length }}
          </span>
          <ElButton size="small" class="shrink-0" @click="sheetVisible = true">答题卡</ElButton>
          <!-- 答题卡横向长条只在大屏展开，小屏走抽屉，避免底栏被撑爆 -->
          <div class="hidden min-w-0 flex-1 md:block">
            <ExamAnswerSheet
              variant="inline"
              :groups="sheetGroups"
              :answers="attempt.answers"
              :current-id="activeQuestionId"
              :flagged="flaggedQuestions"
              @select="selectQuestion"
              @toggle-flag="toggleFlag"
            />
          </div>
          <ElButton size="small" type="primary" class="ml-auto shrink-0 md:ml-0" :loading="submitting" @click="onAdvance">
            {{
              isLastModule
                ? '交卷'
                : isFullMode
                  ? '提交本分项并继续'
                  : '下一分项'
            }}
          </ElButton>
        </div>
      </div>

      <ElDrawer v-model="sheetVisible" title="答题卡" size="min(360px, 88vw)">
        <ExamAnswerSheet
          variant="drawer"
          :groups="sheetGroups"
          :answers="attempt.answers"
          :current-id="activeQuestionId"
          :flagged="flaggedQuestions"
          @select="selectQuestion"
          @toggle-flag="toggleFlag"
        />
        <div class="mt-4 border-t border-border pt-3 text-xs text-muted">
          <p>听力与阅读为客观题，交卷后自动批改；写作与口语只记录作答。</p>
          <p class="mt-1">评分模块：{{ isScoredModule(activeSection.module) ? '自动批改' : '仅记录' }}</p>
          <p class="mt-1">标记仅供本次作答自查，不参与评分。</p>
        </div>
      </ElDrawer>

      <!-- 阅读取词：选中单词后就地查词，可直接进生词本；词包未收录也允许收录原文 -->
      <SelectionLookupCard
        v-if="lookup"
        :lookup="lookup"
        :busy="lookupBusy"
        @add="addLookupToNotebook"
        @close="closeLookup"
      />
    </template>
  </div>
</template>
