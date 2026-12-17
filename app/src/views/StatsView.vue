<script setup lang="ts">
/**
 * @description 统计页（PRD 4.7 / 10.1）：概览、打卡、听写、回忆检查、图像帮助度与最近复习记录。
 * 数据全部来自服务层；图像帮助度只统计有反馈的图片，无反馈时诚实提示（PRD 3.2 指标）。
 */
import {
  ElButton,
  ElCollapse,
  ElCollapseItem,
  ElMessage,
  ElProgress,
  ElTable,
  ElTableColumn,
  ElTag,
} from 'element-plus'
import { computed, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import type { ExperimentReport } from '@/core/experiment'
import { buildTrend } from '@/core/examTrend'
import type { WeeklySnapshot } from '@/models/weekly-snapshot'
import type { Grade, ReviewLog } from '@/models/learning'
import { getEntry, getPack } from '@/packs/environment-60'
import { dailyStatsService } from '@/services/dailyStatsService'
import { dictationService } from '@/services/dictationService'
import { ensureEntryCatalog, findEntry } from '@/services/entryCatalog'
import { examService } from '@/services/examService'
import { experimentService } from '@/services/experimentService'
import { feedbackService } from '@/services/feedbackService'
import { notebookService } from '@/services/notebookService'
import { recallService, type RecallStageStats } from '@/services/recallService'
import { bookIdOfEntry, studyPlanService, type ActiveBookSummary } from '@/services/studyPlanService'
import { studyService } from '@/services/studyService'
import { settingsService } from '@/services/settingsService'
import { typingService } from '@/services/typingService'
import { buildWeeklyReview, type WeeklyReview } from '@/core/weeklyReview'
import { buildWeeklyTrend } from '@/core/weeklyTrend'
import { weeklySnapshotService } from '@/services/weeklySnapshotService'
import TrendSparkline from '@/components/ui/TrendSparkline.vue'
import UiProgressRing from '@/components/ui/UiProgressRing.vue'
import SceneImage from '@/components/common/SceneImage.vue'
import { addDays, formatClock, formatMonthDay, startOfToday } from '@/utils/datetime'

const pack = getPack()

/** 复制周报复盘文案：写剪贴板成功与否都给可见反馈，不静默。 */
async function copyReview(): Promise<void> {
  if (!weeklyReview.value) return
  try {
    await navigator.clipboard.writeText(weeklyReview.value.text)
    ElMessage.success('复盘文案已复制到剪贴板')
  } catch (error: unknown) {
    ElMessage.error(error instanceof Error ? `复制失败：${error.message}` : '复制失败')
  }
}

const GRADE_LABELS: Record<Grade, string> = { 1: '忘记', 2: '认识', 3: '秒懂' }

interface ImageStatRow {
  imageFile: string
  helpful: number
  mismatched: number
  rate: number
  lemmas: string[]
}

/** 统计范围：词汇类指标只算当前学习词书；打卡天数、模考、打字仍是全局。 */
const activeBook = ref<ActiveBookSummary | null>(null)
const totalReviews = ref(0)
const learnedEntries = ref(0)
const notebookCount = ref(0)
const dueToday = ref(0)
const streak = ref(0)
const totalStudyDays = ref(0)
const dictation = ref({ total: 0, correct: 0, accuracy: 0 })
const recall = ref<Record<'24h' | '7d', RecallStageStats> | null>(null)
const imageStats = ref<ImageStatRow[]>([])
const recentLogs = ref<ReviewLog[]>([])
const experiment = ref<ExperimentReport | null>(null)
/** 近 7 天跨域概览：词汇、模考、打字放在同一屏，回答「这周有没有进步」。 */
const weekNew = ref(0)
const weekReviews = ref(0)
const weekBand = ref<number | null>(null)
const typingAvgWpm = ref<number | null>(null)
/** 周报复盘：既有近 7 天数字的叙事化组合，可复制分享。 */
const weeklyReview = ref<WeeklyReview | null>(null)
/** 历史周报（最近 8 周，倒序）；本周快照生成后一并刷新。 */
const weeklyHistory = ref<WeeklySnapshot[]>([])
/** 跨周趋势：四条迷你折线（升序），null 断线。 */
const trendSeries = computed(() => {
  const trend = buildWeeklyTrend(weeklyHistory.value)
  return [
    { label: '每周新学词', values: trend.newLearned.map((point) => point.value) },
    { label: '每周复习次数', values: trend.reviewCount.map((point) => point.value) },
    { label: '模考均分', values: trend.examAverage.map((point) => point.value) },
    { label: '打字 WPM', values: trend.typingWpm.map((point) => point.value) },
  ]
})
const experimentRows = computed(() =>
  experiment.value
    ? [
        { label: 'A 组（有图）', stages: experiment.value.groupA.stages },
        { label: 'B 组（无图）', stages: experiment.value.groupB.stages },
      ]
    : [],
)

/** 概览数字墙：题签眉标 + 等宽数字，替代 el-statistic 卡片堆叠。 */
const overviewStats = computed(() => [
  { label: '累计评分', value: totalReviews.value },
  { label: '已学词', value: learnedEntries.value },
  { label: '生词本', value: notebookCount.value },
  { label: '今日到期', value: dueToday.value },
  { label: '连续天数', value: streak.value },
  { label: '累计学习天', value: totalStudyDays.value },
])

onMounted(async () => {
  const now = Date.now()
  const weekStart = addDays(startOfToday(now), -6)
  await ensureEntryCatalog()
  activeBook.value = await studyPlanService.getActiveBookSummary()
  const bookId = activeBook.value.bookId
  const [
    reviews,
    learned,
    notebook,
    due,
    streakValue,
    totalDays,
    dictationStats,
    recallStats,
    imageByFile,
    recent,
    experimentReport,
    newThisWeek,
    reviewsThisWeek,
    attempts,
    typingTotals,
  ] = await Promise.all([
      studyService.getTotalReviewCount(bookId),
      studyService.getLearnedEntryCount(bookId),
      notebookService.list(),
      studyService.getDueCounts(now, bookId),
      dailyStatsService.getStreak(now),
      dailyStatsService.getTotalStudyDays(),
      dictationService.getOverallStats(bookId),
      recallService.getStats(bookId),
      feedbackService.statsByImage(bookId),
      studyService.listRecentReviewLogs(10, bookId),
      experimentService.getReport(),
      studyService.getNewLearnedSince(weekStart, now, bookId),
      studyService.getReviewCountBetween(weekStart, now, bookId),
      examService.listAllAttempts(),
      typingService.getTotals(),
    ])
  totalReviews.value = reviews
  learnedEntries.value = learned
  notebookCount.value = notebook.filter((item) => entryBelongsToBook(item.entryId, bookId)).length
  dueToday.value = due.learning + due.review
  streak.value = streakValue
  totalStudyDays.value = totalDays
  dictation.value = dictationStats
  recall.value = recallStats
  imageStats.value = buildImageRows(imageByFile, bookId)
  recentLogs.value = recent
  experiment.value = experimentReport
  weekNew.value = newThisWeek
  weekReviews.value = reviewsThisWeek
  const trend = buildTrend(attempts)
  weekBand.value = trend.length > 0 ? (trend[trend.length - 1]?.overallBand ?? null) : null
  typingAvgWpm.value = typingTotals.total === 0 ? null : Math.round(typingTotals.avgWpm)
  const goal = await settingsService.getDailyNewGoal()
  weeklyReview.value = buildWeeklyReview({
    now,
    newLearned: newThisWeek,
    reviewCount: reviewsThisWeek,
    examAverage: weekBand.value,
    typingWpm: typingAvgWpm.value,
    streak: streakValue,
    dailyGoal: goal,
  })
  // 历史周报（P4）：本周快照幂等写入（同周覆盖），并拉最近 8 周供翻阅；失败不阻塞统计页。
  try {
    await weeklySnapshotService.snapshotIfDue(
      {
        text: weeklyReview.value.text,
        newLearned: newThisWeek,
        reviewCount: reviewsThisWeek,
        examAverage: weekBand.value,
        typingWpm: typingAvgWpm.value,
        streak: streakValue,
      },
      now,
    )
    weeklyHistory.value = await weeklySnapshotService.list(8)
  } catch (error: unknown) {
    console.warn('历史周报快照失败：', error)
  }
})

async function removeWeeklySnapshot(snapshot: WeeklySnapshot): Promise<void> {
  await weeklySnapshotService.remove(snapshot.weekStart)
  weeklyHistory.value = weeklyHistory.value.filter((item) => item.weekStart !== snapshot.weekStart)
  ElMessage.success('该周复盘已删除')
}

/** 把「图片 → 反馈计数」转成带词条名与有帮助率的展示行，无反馈图片不展示。 */
function buildImageRows(
  byFile: Record<string, { helpful: number; mismatched: number }>,
  bookId: string,
): ImageStatRow[] {
  const entriesByImage = new Map<string, string[]>()
  for (const entry of pack.entries) {
    if (!entry.imageFile || !entryBelongsToBook(entry.id, bookId)) continue
    const lemmas = entriesByImage.get(entry.imageFile) ?? []
    lemmas.push(entry.lemma)
    entriesByImage.set(entry.imageFile, lemmas)
  }
  return Object.entries(byFile)
    .filter(([imageFile]) => entriesByImage.has(imageFile))
    .map(([imageFile, counts]) => ({
      imageFile,
      ...counts,
      rate: counts.helpful + counts.mismatched === 0 ? 0 : counts.helpful / (counts.helpful + counts.mismatched),
      lemmas: entriesByImage.get(imageFile) ?? [],
    }))
    .sort((left, right) => right.helpful + right.mismatched - (left.helpful + left.mismatched))
}

/** 统计页按当前词书过滤；导入词书词条走目录回查，未知词条不强行归到当前书。 */
function entryBelongsToBook(entryId: string | undefined, bookId: string): boolean {
  if (!entryId) return false
  const entry = findEntry(entryId) ?? getEntry(entryId)
  return entry ? bookIdOfEntry(entry) === bookId : false
}

function lemmaOf(entryId: string): string {
  return getEntry(entryId)?.lemma ?? entryId
}

function percent(value: number): string {
  return `${Math.round(value * 100)}%`
}

function accuracyPercent(value: number): number {
  return Math.round(value * 100)
}

/** 缩略图缺失时由 SceneImage 的 fallback-src 回退到原图路径。 */
</script>

<template>
  <div class="flex flex-col gap-6">
    <div class="flex items-center justify-between">
      <div>
        <p class="type-eyebrow mb-1">学习统计</p>
        <h1 class="type-h1">学习统计</h1>
        <p class="mt-1 text-xs text-muted">
          当前词书：{{ activeBook?.title ?? '加载中' }} · 词汇类指标只统计这一本；连续天数、模考与打字为全局数据
        </p>
      </div>
      <RouterLink to="/" class="no-underline">
        <el-button link type="primary">返回首页</el-button>
      </RouterLink>
    </div>

    <!-- 概览：墨线分组数字墙（非卡片堆叠），进度环呈现学习完成度 -->
    <section class="ui-panel-pad anim-fade-up">
      <div class="flex flex-col gap-6 sm:flex-row sm:items-center">
        <!-- 词书进度环：已学词 / 总词数 -->
        <UiProgressRing
          class="shrink-0 text-primary"
          :value="activeBook && activeBook.wordCount > 0 ? learnedEntries / activeBook.wordCount : 0"
          :label="`${Math.round(activeBook && activeBook.wordCount > 0 ? (learnedEntries / activeBook.wordCount) * 100 : 0)}%`"
          caption="已学比例"
          :size="104"
        />
        <div class="grid flex-1 grid-cols-2 gap-x-8 gap-y-4 sm:grid-cols-3">
          <div v-for="stat in overviewStats" :key="stat.label">
            <p class="type-eyebrow">{{ stat.label }}</p>
            <p class="type-numeric mt-1 text-2xl text-text">{{ stat.value }}</p>
          </div>
        </div>
      </div>
    </section>

    <!-- 近 7 天跨域概览：词汇、模考、打字同一屏 -->
    <section class="ui-panel-pad anim-fade-up" style="animation-delay: 60ms">
      <div class="mb-3 flex items-baseline justify-between">
        <h2 class="text-base font-semibold">近 7 天</h2>
        <RouterLink to="/exam/trend" class="text-xs text-primary no-underline">成绩趋势 →</RouterLink>
      </div>
      <div class="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div>
          <p class="type-eyebrow">新学词</p>
          <p class="type-numeric mt-1 text-2xl text-text">{{ weekNew }}</p>
        </div>
        <div>
          <p class="type-eyebrow">评分次数</p>
          <p class="type-numeric mt-1 text-2xl text-text">{{ weekReviews }}</p>
        </div>
        <div>
          <p class="type-eyebrow">最近模考均分</p>
          <p class="type-numeric mt-1 text-2xl text-text">
            {{ weekBand === null ? '—' : weekBand }}
          </p>
          <p class="mt-1 text-xs text-muted">{{ weekBand === null ? '还没有机考成绩' : '听力 + 阅读' }}</p>
        </div>
        <div>
          <p class="type-eyebrow">打字平均 WPM</p>
          <p class="type-numeric mt-1 text-2xl text-text">
            {{ typingAvgWpm === null ? '—' : typingAvgWpm }}
          </p>
          <p class="mt-1 text-xs text-muted">{{ typingAvgWpm === null ? '还没有打字记录' : '全历史平均' }}</p>
        </div>
      </div>
      <div v-if="weeklyReview" class="mt-4 rounded-card bg-surface-muted p-3 text-sm leading-6">
        <p class="text-text">{{ weeklyReview.lines[0] }}</p>
        <p v-for="line in weeklyReview.lines.slice(1)" :key="line" class="mt-1 text-muted">{{ line }}</p>
        <el-button size="small" class="mt-2" @click="copyReview">复制复盘文案</el-button>
      </div>
      <div v-if="weeklyHistory.length > 0" class="mt-4 border-t border-divider pt-3">
        <h3 class="mb-2 text-sm font-semibold text-text">历史周报（最近 8 周，全部词书）</h3>
        <!-- 跨周趋势：四条迷你折线，null 断线（如某周无模考） -->
        <div class="mb-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div v-for="series in trendSeries" :key="series.label" class="rounded-card bg-surface-muted p-2">
            <p class="text-xs text-muted">{{ series.label }}</p>
            <TrendSparkline :points="series.values" :width="180" :height="40" class="mt-1" />
          </div>
        </div>
        <el-collapse>
          <el-collapse-item v-for="snapshot in weeklyHistory" :key="snapshot.weekStart" :name="snapshot.weekStart">
            <template #title>
              <span class="text-xs text-muted">本周始于 {{ snapshot.weekStart }} · 新学 {{ snapshot.newLearned }} 词 · 复习 {{ snapshot.reviewCount }} 次</span>
            </template>
            <p class="whitespace-pre-line text-xs leading-5 text-muted">{{ snapshot.text }}</p>
            <el-button size="small" link type="danger" class="mt-2" @click="removeWeeklySnapshot(snapshot)">删除该周</el-button>
          </el-collapse-item>
        </el-collapse>
      </div>
    </section>

    <!-- 听写与回忆检查 -->
    <section class="grid gap-6 anim-fade-up sm:grid-cols-2" style="animation-delay: 120ms">
      <div class="ui-panel-pad text-sm">
        <h2 class="mb-3 text-base font-semibold">词汇听写</h2>
        <p v-if="dictation.total === 0" class="text-muted">还没有听写记录。</p>
        <template v-else>
          <p class="mb-2 text-text">
            共 {{ dictation.total }} 题 · 正确 {{ dictation.correct }} 题 ·
            正确率 <strong>{{ percent(dictation.accuracy) }}</strong>
          </p>
          <el-progress :percentage="accuracyPercent(dictation.accuracy)" :stroke-width="8" />
        </template>
      </div>

      <div class="ui-panel-pad text-sm">
        <h2 class="mb-3 text-base font-semibold">回忆检查</h2>
        <template v-if="recall">
          <p class="text-text">
            24 小时留存：{{ recall['24h'].recalled }}/{{ recall['24h'].total }}
            <span v-if="recall['24h'].total > 0" class="text-muted">（{{ percent(recall['24h'].accuracy) }}）</span>
          </p>
          <p class="mt-1 text-text">
            7 天留存：{{ recall['7d'].recalled }}/{{ recall['7d'].total }}
            <span v-if="recall['7d'].total > 0" class="text-muted">（{{ percent(recall['7d'].accuracy) }}）</span>
          </p>
        </template>
      </div>
    </section>

    <!-- 图像帮助度（PRD 3.2 指标展示） -->
    <section class="ui-panel-pad text-sm anim-fade-up" style="animation-delay: 180ms">
      <h2 class="mb-1 text-base font-semibold">场景图帮助度</h2>
      <p class="mb-4 text-muted">按你反馈的「有帮助 / 不贴切」统计，用于验证图片记忆价值。</p>
      <p v-if="imageStats.length === 0" class="text-muted">暂无图片反馈。学习中遇到图片时可以提交反馈。</p>
      <ul v-else class="divide-y divide-divider">
        <li v-for="row in imageStats" :key="row.imageFile" class="flex flex-wrap items-center gap-3 py-2">
          <!-- 列表只加载 160px 缩略图（D44），原图留给详情与学习卡片 -->
          <div class="w-16 shrink-0 overflow-hidden rounded-sm">
            <SceneImage
              :src="`/assets/images/thumbs/${row.imageFile}`"
              :fallback-src="`/assets/images/${row.imageFile}`"
              :zoom-src="`/assets/images/${row.imageFile}`"
              :alt="`${row.lemmas.join('、')} 的场景图`"
              :lemma="row.lemmas[0]"
            />
          </div>
          <span class="w-32 truncate text-text">{{ row.lemmas.join('、') }}</span>
          <span class="text-muted">有帮助 {{ row.helpful }} · 不贴切 {{ row.mismatched }}</span>
          <span class="ml-auto flex w-40 items-center gap-2">
            <el-progress :percentage="accuracyPercent(row.rate)" :stroke-width="6" class="flex-1" />
            <span class="type-numeric text-sm text-text">{{ percent(row.rate) }}</span>
          </span>
        </li>
      </ul>
    </section>

    <!-- 图像价值对照实验（PRD 1.3 验证） -->
    <section class="ui-panel-pad text-sm anim-fade-up" style="animation-delay: 240ms">
      <h2 class="mb-1 text-base font-semibold">图像价值对照实验</h2>
      <p class="mb-4 text-muted">
        A 组（有图）/ B 组（无图）各 30 词，对比 24 小时与 7 日回忆留存；仅首批 60 词参与，扩展词不参与。
      </p>
      <p v-if="!experiment" class="text-muted">暂无实验数据。</p>
      <template v-else>
        <el-table :data="experimentRows" border>
          <el-table-column prop="label" label="分组" min-width="110" />
          <el-table-column label="24 小时回忆" min-width="150">
            <template #default="{ row }">
              <template v-if="row.stages['24h'].total > 0">
                {{ row.stages['24h'].recalled }}/{{ row.stages['24h'].total }}
                <span class="text-muted">（{{ percent(row.stages['24h'].rate) }}）</span>
                <el-tag v-if="!row.stages['24h'].sampleEnough" type="warning" size="small" class="ml-1">样本不足</el-tag>
              </template>
              <span v-else class="text-muted">暂无记录</span>
            </template>
          </el-table-column>
          <el-table-column label="7 日回忆" min-width="150">
            <template #default="{ row }">
              <template v-if="row.stages['7d'].total > 0">
                {{ row.stages['7d'].recalled }}/{{ row.stages['7d'].total }}
                <span class="text-muted">（{{ percent(row.stages['7d'].rate) }}）</span>
                <el-tag v-if="!row.stages['7d'].sampleEnough" type="warning" size="small" class="ml-1">样本不足</el-tag>
              </template>
              <span v-else class="text-muted">暂无记录</span>
            </template>
          </el-table-column>
        </el-table>
        <p class="mt-3 text-text">
          A 组图片帮助度：
          <template v-if="experiment.aImageHelpfulness.n > 0">
            有帮助 {{ experiment.aImageHelpfulness.helpful }}/{{ experiment.aImageHelpfulness.n }}
            （{{ percent(experiment.aImageHelpfulness.rate) }}）
            <el-tag v-if="!experiment.aImageHelpfulness.sampleEnough" type="warning" size="small" class="ml-1">样本不足</el-tag>
          </template>
          <span v-else class="text-muted">暂无反馈</span>
        </p>
        <p class="mt-1 text-xs text-muted">
          每组每阶段至少 {{ experiment.minSample }} 条记录才具备对照意义，未达到时仅展示、不作结论。
        </p>
      </template>
    </section>

    <!-- 最近复习记录 -->
    <section class="ui-panel-pad text-sm anim-fade-up" style="animation-delay: 300ms">
      <div class="mb-3 flex items-center justify-between">
        <h2 class="text-base font-semibold">最近复习</h2>
        <RouterLink to="/history" class="no-underline">
          <el-button link type="primary">查看全部</el-button>
        </RouterLink>
      </div>
      <p v-if="recentLogs.length === 0" class="text-muted">还没有复习记录。</p>
      <ul v-else class="divide-y divide-divider">
        <li v-for="log in recentLogs" :key="log.id" class="flex flex-wrap items-center gap-3 py-2">
          <el-tag size="small" effect="plain">{{ GRADE_LABELS[log.grade] }}</el-tag>
          <RouterLink :to="`/word/${log.entryId}`" class="type-word text-base text-text underline-offset-4 hover:underline">
            {{ lemmaOf(log.entryId) }}
          </RouterLink>
          <span class="ml-auto text-muted">
            {{ formatMonthDay(log.reviewedAt) }} {{ formatClock(log.reviewedAt) }}
          </span>
        </li>
      </ul>
    </section>
  </div>
</template>
