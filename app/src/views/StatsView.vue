<script setup lang="ts">
/**
 * @description 统计页（PRD 4.7 / 10.1）：概览、打卡、听写、回忆检查、图像帮助度与最近复习记录。
 * 数据全部来自服务层；图像帮助度只统计有反馈的图片，无反馈时诚实提示（PRD 3.2 指标）。
 */
import {
  ElButton,
  ElProgress,
  ElStatistic,
  ElTable,
  ElTableColumn,
  ElTag,
} from 'element-plus'
import { computed, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import type { ExperimentReport } from '@/core/experiment'
import type { Grade, ReviewLog } from '@/models/learning'
import { getEntry, getPack } from '@/packs/environment-60'
import { dailyStatsService } from '@/services/dailyStatsService'
import { dictationService } from '@/services/dictationService'
import { experimentService } from '@/services/experimentService'
import { feedbackService } from '@/services/feedbackService'
import { notebookService } from '@/services/notebookService'
import { recallService, type RecallStageStats } from '@/services/recallService'
import { studyService } from '@/services/studyService'
import { formatClock, formatMonthDay } from '@/utils/datetime'

const pack = getPack()

const GRADE_LABELS: Record<Grade, string> = { 1: '忘记', 2: '认识', 3: '秒懂' }

interface ImageStatRow {
  imageFile: string
  helpful: number
  mismatched: number
  rate: number
  lemmas: string[]
}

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
const experimentRows = computed(() =>
  experiment.value
    ? [
        { label: 'A 组（有图）', stages: experiment.value.groupA.stages },
        { label: 'B 组（无图）', stages: experiment.value.groupB.stages },
      ]
    : [],
)

onMounted(async () => {
  const now = Date.now()
  const [reviews, learned, notebook, due, streakValue, totalDays, dictationStats, recallStats, imageByFile, recent, experimentReport] =
    await Promise.all([
      studyService.getTotalReviewCount(),
      studyService.getLearnedEntryCount(),
      notebookService.list(),
      studyService.getDueCounts(now),
      dailyStatsService.getStreak(now),
      dailyStatsService.getTotalStudyDays(),
      dictationService.getOverallStats(),
      recallService.getStats(),
      feedbackService.statsByImage(),
      studyService.listRecentReviewLogs(10),
      experimentService.getReport(),
    ])
  totalReviews.value = reviews
  learnedEntries.value = learned
  notebookCount.value = notebook.length
  dueToday.value = due.learning + due.review
  streak.value = streakValue
  totalStudyDays.value = totalDays
  dictation.value = dictationStats
  recall.value = recallStats
  imageStats.value = buildImageRows(imageByFile)
  recentLogs.value = recent
  experiment.value = experimentReport
})

/** 把「图片 → 反馈计数」转成带词条名与有帮助率的展示行，无反馈图片不展示。 */
function buildImageRows(byFile: Record<string, { helpful: number; mismatched: number }>): ImageStatRow[] {
  const entriesByImage = new Map<string, string[]>()
  for (const entry of pack.entries) {
    if (!entry.imageFile) continue
    const lemmas = entriesByImage.get(entry.imageFile) ?? []
    lemmas.push(entry.lemma)
    entriesByImage.set(entry.imageFile, lemmas)
  }
  return Object.entries(byFile)
    .map(([imageFile, counts]) => ({
      imageFile,
      ...counts,
      rate: counts.helpful + counts.mismatched === 0 ? 0 : counts.helpful / (counts.helpful + counts.mismatched),
      lemmas: entriesByImage.get(imageFile) ?? [],
    }))
    .sort((left, right) => right.helpful + right.mismatched - (left.helpful + left.mismatched))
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
</script>

<template>
  <div class="flex flex-col gap-6">
    <div class="flex items-center justify-between">
      <h1 class="text-xl font-bold">学习统计</h1>
      <RouterLink to="/" class="no-underline">
        <el-button link type="primary">返回首页</el-button>
      </RouterLink>
    </div>

    <!-- 概览 -->
    <section class="rounded-2xl border border-border bg-surface p-5">
      <h2 class="mb-3 text-base font-semibold">概览</h2>
      <div class="grid grid-cols-2 gap-4 sm:grid-cols-3">
        <el-statistic title="累计评分次数" :value="totalReviews" />
        <el-statistic title="已学词" :value="learnedEntries" />
        <el-statistic title="生词本条目" :value="notebookCount" />
        <el-statistic title="今日到期" :value="dueToday" />
        <el-statistic title="连续学习天数" :value="streak" />
        <el-statistic title="累计学习天数" :value="totalStudyDays" />
      </div>
    </section>

    <!-- 听写与回忆检查 -->
    <section class="grid gap-6 sm:grid-cols-2">
      <div class="rounded-2xl border border-border bg-surface p-5 text-sm">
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

      <div class="rounded-2xl border border-border bg-surface p-5 text-sm">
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
    <section class="rounded-2xl border border-border bg-surface p-5 text-sm">
      <h2 class="mb-1 text-base font-semibold">场景图帮助度</h2>
      <p class="mb-4 text-muted">按你反馈的「有帮助 / 不贴切」统计，用于验证图片记忆价值。</p>
      <p v-if="imageStats.length === 0" class="text-muted">暂无图片反馈。学习中遇到图片时可以提交反馈。</p>
      <ul v-else class="divide-y divide-border">
        <li v-for="row in imageStats" :key="row.imageFile" class="flex flex-wrap items-center gap-3 py-2">
          <img
            :src="`/assets/images/${row.imageFile}`"
            :alt="`${row.lemmas.join('、')} 的场景图`"
            class="h-10 w-16 rounded object-cover"
            loading="lazy"
          />
          <span class="w-32 truncate text-text">{{ row.lemmas.join('、') }}</span>
          <span class="text-muted">有帮助 {{ row.helpful }} · 不贴切 {{ row.mismatched }}</span>
          <span class="ml-auto flex w-40 items-center gap-2">
            <el-progress :percentage="accuracyPercent(row.rate)" :stroke-width="6" class="flex-1" />
            <span class="font-semibold text-text">{{ percent(row.rate) }}</span>
          </span>
        </li>
      </ul>
    </section>

    <!-- 图像价值对照实验（PRD 1.3 验证） -->
    <section class="rounded-2xl border border-border bg-surface p-5 text-sm">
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
    <section class="rounded-2xl border border-border bg-surface p-5 text-sm">
      <div class="mb-3 flex items-center justify-between">
        <h2 class="text-base font-semibold">最近复习</h2>
        <RouterLink to="/history" class="no-underline">
          <el-button link type="primary">查看全部</el-button>
        </RouterLink>
      </div>
      <p v-if="recentLogs.length === 0" class="text-muted">还没有复习记录。</p>
      <ul v-else class="divide-y divide-border">
        <li v-for="log in recentLogs" :key="log.id" class="flex flex-wrap items-center gap-3 py-2">
          <el-tag size="small" effect="plain">{{ GRADE_LABELS[log.grade] }}</el-tag>
          <RouterLink :to="`/word/${log.entryId}`" class="font-semibold text-text underline-offset-4 hover:underline">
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
