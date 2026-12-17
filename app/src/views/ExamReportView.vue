<script setup lang="ts">
// 机考成绩单：客观题正确数、分项得分与 band 参考换算、用时统计、逐题回顾。
// 写作与口语不自动评分，成绩单只展示作答记录与待人工/自评提示。
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElButton, ElDialog, ElMessage, ElOption, ElRadioButton, ElRadioGroup, ElSelect, ElTag } from 'element-plus'
import { diffSentences, diffWords, type DiffSegment } from '@/core/textDiff'
import type { ExamAttempt, ExamModule, ExamReviewItem } from '@/models/exam'
import { EXAM_KIND_LABELS, EXAM_MODULE_LABELS, formatSpentTime } from '@/core/exam'
import { buildExamTimingReport, SLOW_QUESTION_MULTIPLIER } from '@/core/examTiming'
import { summarizeRubric } from '@/core/writingRubric'
import { examService } from '@/services/examService'
import { speakingService } from '@/services/speakingService'
import { formatClock, formatMonthDay } from '@/utils/datetime'
import WritingCheckPanel from '@/components/exam/WritingCheckPanel.vue'
import ExamTaskImage from '@/components/exam/ExamTaskImage.vue'

const props = defineProps<{ attemptId: string }>()
const router = useRouter()

const attempt = ref<ExamAttempt | null>(null)
const loading = ref(true)
const error = ref('')
const reviewModule = ref<ExamModule>('listening')

const result = computed(() => attempt.value?.result ?? null)
const timingReport = computed(() => (attempt.value ? buildExamTimingReport(attempt.value) : null))
/** 慢题总数：跨模块累加超时题（>2×官方节奏），>0 时成绩单提供专项重练入口。 */
const slowTotal = computed(() => timingReport.value?.modules.reduce((sum, module) => sum + module.slowQuestionNumbers.length, 0) ?? 0)
const timingBusy = ref(false)
const recordedSections = computed(() => result.value?.sections.filter((item) => item.status === 'recorded') ?? [])
const totalSpent = computed(() =>
  (result.value?.sections ?? []).reduce((sum, item) => sum + (item.spentMs ?? 0), 0),
)
const modulesWithReview = computed(() => {
  const modules = new Set<ExamModule>()
  for (const item of result.value?.review ?? []) modules.add(item.module)
  return [...modules]
})
const reviewItems = computed<ExamReviewItem[]>(() =>
  (result.value?.review ?? []).filter((item) => item.module === reviewModule.value),
)
const reviewSummary = computed(() => {
  const items = reviewItems.value
  const judged = items.filter((item) => item.correct !== undefined)
  return {
    total: items.length,
    correct: judged.filter((item) => item.correct === true).length,
    judged: judged.length,
  }
})
/** 口语录音的临时对象 URL：按题号索引，卸载时统一释放。 */
const speakingUrls = ref<Record<string, string>>({})
const essayIds = computed(() =>
  reviewItems.value.filter((item) => item.kind === 'essay').map((item) => item.questionId),
)

function essayTaskIndex(questionId: string): 1 | 2 {
  return essayIds.value.indexOf(questionId) === 1 ? 2 : 1
}

async function loadRecordings(): Promise<void> {
  const rows = await speakingService.listByAttempt(props.attemptId)
  const urls: Record<string, string> = {}
  for (const row of rows) urls[row.questionId] = URL.createObjectURL(row.blob)
  speakingUrls.value = urls
}

async function load(): Promise<void> {
  loading.value = true
  try {
    const record = await examService.getAttempt(props.attemptId)
    if (!record) {
      error.value = '找不到这份成绩单，可能已被删除。'
      return
    }
    attempt.value = record
    const first = record.result?.review[0]
    if (first) reviewModule.value = first.module
    await loadRecordings()
  } catch (err) {
    error.value = err instanceof Error ? err.message : '成绩单加载失败'
  } finally {
    loading.value = false
  }
}

function submittedText(ts: number | undefined): string {
  if (!ts) return '—'
  return `${formatMonthDay(ts)} ${formatClock(ts)}`
}

function bandText(band: number | null | undefined): string {
  return typeof band === 'number' ? band.toFixed(1) : '—'
}

function answerText(item: ExamReviewItem): string {
  return item.response.trim() ? item.response : '未作答'
}

function reviewTag(item: ExamReviewItem): { text: string; type: 'success' | 'danger' | 'info' } {
  if (item.correct === undefined) return { text: '仅记录', type: 'info' }
  return item.correct ? { text: '正确', type: 'success' } : { text: '错误', type: 'danger' }
}

/** 生成慢题专项重练卷并直接进入作答：诊断 → 处方，一跳完成。 */
async function createSlowDrill(): Promise<void> {
  if (!attempt.value || timingBusy.value) return
  timingBusy.value = true
  try {
    const drill = await examService.createSlowDrillPaper(attempt.value.id)
    await router.push(`/exam/run/${drill.paperId}`)
  } catch (error: unknown) {
    ElMessage.error(error instanceof Error ? error.message : '慢题卷生成失败')
  } finally {
    timingBusy.value = false
  }
}

// 写作自评摘要（P1）：attempt.rubric 有该题的勾选结果时，给出整体与四维度达成情况。
// 只读作答时保存的自评，不在成绩单里补算分数。
function rubricSummaryText(questionId: string): string {
  const checks = attempt.value?.rubric?.[questionId]?.checks
  if (!checks) return ''
  const summary = summarizeRubric(essayTaskIndex(questionId) === 1 ? 'task1' : 'task2', checks)
  const checked = summary.byDimension.reduce((sum, item) => sum + item.checked, 0)
  const total = summary.byDimension.reduce((sum, item) => sum + item.total, 0)
  return `${checked}/${total} 条达成`
}

// 写作多稿对比（P3）：初稿 → 最新稿的词数变化；只陈述事实（±词数），不评价好坏。
function draftComparisonText(questionId: string): string | null {
  const drafts = attempt.value?.essayDrafts?.[questionId] ?? []
  if (drafts.length < 2) return null
  const first = drafts[0]
  const last = drafts[drafts.length - 1]
  if (!first || !last) return null
  const delta = last.words - first.words
  const direction = delta === 0 ? '持平' : delta > 0 ? `多 ${delta}` : `少 ${Math.abs(delta)}`
  return `${drafts.length} 稿：初稿 ${first.words} 词 → 最新稿 ${last.words} 词（${direction} 词）`
}

// 词级对比弹窗（P4）：初稿删除标红、新稿新增标绿；LCS 口径见 core/textDiff。
const diffQuestionId = ref('')
const diffMode = ref<'word' | 'sentence'>('word')
const diffSegments = computed<DiffSegment[]>(() => {
  const drafts = attempt.value?.essayDrafts?.[diffQuestionId.value] ?? []
  const first = drafts[0]
  const last = drafts[drafts.length - 1]
  if (!first || !last) return []
  return diffMode.value === 'word' ? diffWords(first.text, last.text) : diffSentences(first.text, last.text)
})

function openDiff(questionId: string): void {
  diffQuestionId.value = questionId
}

function rubricDimensionText(questionId: string): { label: string; text: string }[] {
  const checks = attempt.value?.rubric?.[questionId]?.checks
  if (!checks) return []
  const summary = summarizeRubric(essayTaskIndex(questionId) === 1 ? 'task1' : 'task2', checks)
  return summary.byDimension.map((item) => ({ label: item.label, text: `${item.checked}/${item.total}` }))
}

onMounted(load)

onBeforeUnmount(() => {
  Object.values(speakingUrls.value).forEach((url) => URL.revokeObjectURL(url))
})
</script>

<template>
  <div class="space-y-4">
    <div class="flex flex-wrap items-start justify-between gap-3">
      <div>
        <ElButton text size="small" @click="router.push('/exam')">返回套题列表</ElButton>
        <h1 class="mt-1 text-xl font-semibold text-text">机考成绩单</h1>
        <p v-if="attempt" class="mt-1 text-sm text-muted">
          {{ attempt.paperTitle }} · 交卷时间 {{ submittedText(attempt.submittedAt) }}
        </p>
      </div>
      <ElButton v-if="attempt" size="small" type="primary" @click="router.push(`/exam/run/${attempt.paperId}`)">
        再考一次
      </ElButton>
    </div>

    <p v-if="loading" class="text-sm text-muted">正在加载成绩单…</p>
    <p v-else-if="error" class="rounded-card border border-border bg-surface p-4 text-sm text-danger shadow-card">{{ error }}</p>

    <template v-else-if="attempt && result">
      <section class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div class="rounded-card border border-border bg-surface p-4 shadow-card">
          <p class="text-xs text-muted">客观题正确</p>
          <p class="mt-1 text-2xl font-bold tabular-nums text-text">
            {{ result.objectiveCorrect }}<span class="text-sm font-medium text-muted"> / {{ result.objectiveTotal }}</span>
          </p>
        </div>
        <div class="rounded-card border border-border bg-surface p-4 shadow-card">
          <p class="text-xs text-muted">听力 band（参考）</p>
          <p class="mt-1 text-2xl font-bold tabular-nums text-primary">{{ bandText(result.listeningBand) }}</p>
        </div>
        <div class="rounded-card border border-border bg-surface p-4 shadow-card">
          <p class="text-xs text-muted">阅读 band（参考）</p>
          <p class="mt-1 text-2xl font-bold tabular-nums text-primary">{{ bandText(result.readingBand) }}</p>
        </div>
        <div class="rounded-card border border-border bg-surface p-4 shadow-card">
          <p class="text-xs text-muted">参考总分（已评分分项）</p>
          <p class="mt-1 text-2xl font-bold tabular-nums text-primary">{{ bandText(result.estimatedOverallBand) }}</p>
        </div>
      </section>

      <p class="rounded-card border border-border bg-surface-muted p-3 text-xs leading-5 text-muted">
        用时合计：{{ formatSpentTime(totalSpent) }}。band 为按官方题数对照表做的参考换算，非正式成绩。
        <template v-if="result.pendingModules.length > 0">
          写作与口语不自动评分，本成绩单不计入总分，需自行或请他人按评分标准评估。
        </template>
      </p>

      <section class="space-y-2">
        <h2 class="text-base font-semibold text-text">分项得分</h2>
        <div class="grid gap-3 sm:grid-cols-2">
          <div
            v-for="score in result.sections"
            :key="score.module"
            class="rounded-card border border-border bg-surface p-4 shadow-card"
          >
            <div class="flex items-center justify-between">
              <p class="text-sm font-semibold text-text">{{ EXAM_MODULE_LABELS[score.module] }}</p>
              <ElTag size="small" effect="light" :type="score.status === 'scored' ? 'success' : 'info'">
                {{ score.status === 'scored' ? '自动批改' : '仅记录' }}
              </ElTag>
            </div>
            <p v-if="score.status === 'scored'" class="mt-2 text-sm text-text">
              正确 {{ score.correct }} / {{ score.total }} 题 · band {{ bandText(score.band) }}
            </p>
            <p v-else class="mt-2 text-sm text-text">任务 {{ score.total }} 项 · {{ score.note ?? '仅记录作答' }}</p>
            <p class="mt-1 text-xs text-muted">用时 {{ formatSpentTime(score.spentMs) }}</p>
          </div>
        </div>
      </section>

      <section class="space-y-2">
        <h2 class="text-base font-semibold text-text">时间分配</h2>
        <p v-if="!timingReport?.available" class="rounded-card border border-border bg-surface-muted p-3 text-xs leading-5 text-muted">
          此记录未采集逐题时间数据（更新前完成的作答）。之后新做的卷子会记录每题作答时刻，交卷后这里给出时间诊断。
        </p>
        <div v-else class="grid gap-3 sm:grid-cols-2">
          <div
            v-for="timing in timingReport.modules"
            :key="timing.module"
            class="rounded-card border border-border bg-surface p-4 shadow-card"
          >
            <div class="flex items-center justify-between">
              <p class="text-sm font-semibold text-text">{{ EXAM_MODULE_LABELS[timing.module] }}</p>
              <span class="text-xs text-muted">已答 {{ timing.answered }} / {{ timing.total }}</span>
            </div>
            <template v-if="timing.paceSeconds">
              <p v-if="timing.avgSeconds !== null" class="mt-2 text-sm text-text">
                已作答题均速
                <strong class="tabular-nums">{{ Math.round(timing.avgSeconds) }}s/题</strong>
                <span class="text-muted">（官方节奏参考 {{ timing.paceSeconds }}s/题，按标准 40 题口径）</span>
              </p>
              <p v-else class="mt-2 text-sm text-muted">作答间隔无法估算（跳题或回改过多）</p>
              <p v-if="timing.slowQuestionNumbers.length" class="mt-1 text-xs text-warn">
                超慢题（超过官方节奏 {{ SLOW_QUESTION_MULTIPLIER }} 倍）：第 {{ timing.slowQuestionNumbers.join('、') }} 题
              </p>
            </template>
            <p v-else class="mt-2 text-xs text-muted">写作/口语按整段作答记录，不做逐题耗时估算</p>
          </div>
          <div v-if="slowTotal > 0" class="rounded-card border border-border bg-surface p-4 shadow-card sm:col-span-2">
            <p class="text-sm text-text">
              共 {{ slowTotal }} 道超时题——不管做对与否，超时都值得单独练一次节奏。
            </p>
            <el-button type="primary" size="small" class="mt-2" :loading="timingBusy" @click="createSlowDrill">
              生成慢题重练卷
            </el-button>
          </div>
        </div>
      </section>

      <section class="space-y-2">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h2 class="text-base font-semibold text-text">逐题回顾</h2>
          <div class="flex items-center gap-2">
            <span class="text-xs text-muted">
              共 {{ reviewSummary.total }} 题 ·
              <template v-if="reviewSummary.judged > 0">正确 {{ reviewSummary.correct }} 题</template>
              <template v-else>本分项不自动判分</template>
            </span>
            <ElSelect v-model="reviewModule" size="small" class="w-32">
              <ElOption
                v-for="module in modulesWithReview"
                :key="module"
                :label="EXAM_MODULE_LABELS[module]"
                :value="module"
              />
            </ElSelect>
          </div>
        </div>

        <div class="space-y-2">
          <article
            v-for="item in reviewItems"
            :key="item.questionId"
            class="rounded-card border border-border bg-surface p-3 shadow-card"
          >
            <div class="flex flex-wrap items-center gap-2">
              <span
                class="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary-soft px-1.5 text-[11px] font-bold tabular-nums text-primary"
              >
                {{ item.number }}
              </span>
              <ElTag size="small" effect="plain" type="info">{{ EXAM_KIND_LABELS[item.kind] }}</ElTag>
              <ElTag size="small" effect="light" :type="reviewTag(item).type">{{ reviewTag(item).text }}</ElTag>
              <span class="text-xs text-muted">{{ item.partTitle }}</span>
            </div>
            <p class="mt-2 whitespace-pre-line text-sm text-text">{{ item.prompt }}</p>
            <div v-if="item.imageAssetId" class="mt-2">
              <ExamTaskImage :asset-id="item.imageAssetId" />
            </div>
            <div class="mt-2 space-y-1 text-xs">
              <p class="text-muted">
                你的作答：<span class="text-text">{{ answerText(item) }}</span>
              </p>
              <p v-if="item.accepted.length > 0" class="text-muted">
                参考答案：<span class="text-text">{{ item.accepted.join(' / ') }}</span>
              </p>
            </div>
            <audio v-if="speakingUrls[item.questionId]" class="mt-2 w-full" controls :src="speakingUrls[item.questionId]" />
            <WritingCheckPanel
              v-if="item.kind === 'essay' && item.response.trim()"
              :text="item.response"
              :task-index="essayTaskIndex(item.questionId)"
            />
            <p v-if="rubricSummaryText(item.questionId)" class="mt-2 rounded-control bg-surface-muted p-2 text-xs leading-5 text-muted">
              自评（四项维度，未评分）：{{ rubricSummaryText(item.questionId) }}
              <template v-for="dim in rubricDimensionText(item.questionId)" :key="dim.label">
                · {{ dim.label }} {{ dim.text }}
              </template>
            </p>
            <p v-if="draftComparisonText(item.questionId)" class="mt-2 rounded-control bg-surface-muted p-2 text-xs leading-5 text-muted">
              多稿记录：{{ draftComparisonText(item.questionId) }}
              <el-button size="small" link type="primary" class="ml-1" @click="openDiff(item.questionId)">
                查看稿间对比
              </el-button>
            </p>
            <p v-if="item.explanation" class="mt-2 rounded-control bg-surface-muted p-2 text-xs leading-5 text-muted">
              {{ item.explanation }}
            </p>
          </article>
        </div>
      </section>

      <p v-if="recordedSections.length > 0" class="text-xs text-muted">
        写作与口语作答已完整保存在本机，可在作答记录中随时回看，不会被自动评分。
      </p>

      <ElDialog :model-value="diffQuestionId !== ''" title="初稿 → 最新稿 对比" width="min(680px, 94vw)" @update:model-value="diffQuestionId = ''">
        <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
          <p class="text-xs text-muted">
            红色删除线 = 初稿有、最新稿删掉；绿色 = 最新稿新增；灰色 = 两稿共有。
          </p>
          <el-radio-group v-model="diffMode" size="small">
            <el-radio-button value="word">词级</el-radio-button>
            <el-radio-button value="sentence">句级</el-radio-button>
          </el-radio-group>
        </div>
        <p class="rounded-control bg-surface-muted p-3 text-sm leading-7">
          <template v-for="(segment, index) in diffSegments" :key="index">
            <del v-if="segment.type === 'removed'" class="rounded bg-danger-soft px-0.5 text-danger line-through">{{ segment.text }} </del>
            <mark v-else-if="segment.type === 'added'" class="rounded bg-primary-soft px-0.5 text-text">{{ segment.text }}</mark>
            <template v-else>{{ segment.text }}</template>
            {{ ' ' }}
          </template>
        </p>
        <template #footer>
          <el-button @click="diffQuestionId = ''">关闭</el-button>
        </template>
      </ElDialog>
    </template>
  </div>
</template>
