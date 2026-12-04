<script setup lang="ts">
/**
 * @description 统计页（PRD 4.7 / 10.1）：概览、打卡、听写、回忆检查、图像帮助度与最近复习记录。
 * 数据全部来自服务层；图像帮助度只统计有反馈的图片，无反馈时诚实提示（PRD 3.2 指标）。
 */
import { computed, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import type { Grade, ReviewLog } from '@/models/learning'
import { getEntry, getPack } from '@/packs/environment-60'
import { dailyStatsService } from '@/services/dailyStatsService'
import { dictationService } from '@/services/dictationService'
import { feedbackService } from '@/services/feedbackService'
import { notebookService } from '@/services/notebookService'
import { recallService, type RecallStageStats } from '@/services/recallService'
import { experimentService } from '@/services/experimentService'
import type { ExperimentReport } from '@/core/experiment'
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
    ? ([
        { label: 'A 组（有图）', stages: experiment.value.groupA.stages },
        { label: 'B 组（无图）', stages: experiment.value.groupB.stages },
      ] as const)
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
</script>

<template>
  <div class="flex flex-col gap-6">
    <div class="flex items-center justify-between">
      <h1 class="text-xl font-bold">学习统计</h1>
      <RouterLink to="/" class="text-sm text-muted underline-offset-4 hover:underline">返回首页</RouterLink>
    </div>

    <!-- 概览 -->
    <section class="rounded-2xl border border-border bg-surface p-5">
      <h2 class="mb-3 text-base font-semibold">概览</h2>
      <div class="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div>
          <p class="text-2xl font-bold text-text">{{ totalReviews }}</p>
          <p class="text-sm text-muted">累计评分次数</p>
        </div>
        <div>
          <p class="text-2xl font-bold text-text">{{ learnedEntries }}</p>
          <p class="text-sm text-muted">已学词</p>
        </div>
        <div>
          <p class="text-2xl font-bold text-text">{{ notebookCount }}</p>
          <p class="text-sm text-muted">生词本条目</p>
        </div>
        <div>
          <p class="text-2xl font-bold text-text">{{ dueToday }}</p>
          <p class="text-sm text-muted">今日到期</p>
        </div>
      </div>
      <div class="mt-4 grid grid-cols-2 gap-4">
        <div>
          <p class="text-2xl font-bold text-text">{{ streak }}</p>
          <p class="text-sm text-muted">连续学习天数</p>
        </div>
        <div>
          <p class="text-2xl font-bold text-text">{{ totalStudyDays }}</p>
          <p class="text-sm text-muted">累计学习天数</p>
        </div>
      </div>
    </section>

    <!-- 听写与回忆检查 -->
    <section class="grid gap-6 sm:grid-cols-2">
      <div class="rounded-2xl border border-border bg-surface p-5 text-sm">
        <h2 class="mb-3 text-base font-semibold">词汇听写</h2>
        <p v-if="dictation.total === 0" class="text-muted">还没有听写记录。</p>
        <p v-else class="text-text">
          共 {{ dictation.total }} 题 · 正确 {{ dictation.correct }} 题 ·
          正确率 <strong>{{ percent(dictation.accuracy) }}</strong>
        </p>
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
          <span class="ml-auto font-semibold text-text">{{ percent(row.rate) }}</span>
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
      <div v-else class="overflow-x-auto">
        <table class="w-full text-left text-text">
          <thead>
            <tr class="text-muted">
              <th class="py-1 pr-4 font-normal">分组</th>
              <th class="py-1 pr-4 font-normal">24 小时回忆</th>
              <th class="py-1 pr-4 font-normal">7 日回忆</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in experimentRows" :key="row.label" class="border-t border-border">
              <td class="py-2 pr-4 font-semibold">{{ row.label }}</td>
              <td v-for="stage in (['24h', '7d'] as const)" :key="stage" class="py-2 pr-4">
                <template v-if="row.stages[stage].total > 0">
                  {{ row.stages[stage].recalled }}/{{ row.stages[stage].total }}
                  <span class="text-muted">（{{ percent(row.stages[stage].rate) }}）</span>
                  <span v-if="!row.stages[stage].sampleEnough" class="ml-1 text-warn">样本不足</span>
                </template>
                <span v-else class="text-muted">暂无记录</span>
              </td>
            </tr>
          </tbody>
        </table>
        <p class="mt-3 text-text">
          A 组图片帮助度：
          <template v-if="experiment.aImageHelpfulness.n > 0">
            有帮助 {{ experiment.aImageHelpfulness.helpful }}/{{ experiment.aImageHelpfulness.n }}
            （{{ percent(experiment.aImageHelpfulness.rate) }}）
            <span v-if="!experiment.aImageHelpfulness.sampleEnough" class="ml-1 text-warn">样本不足</span>
          </template>
          <span v-else class="text-muted">暂无反馈</span>
        </p>
        <p class="mt-1 text-xs text-muted">
          每组每阶段至少 {{ experiment.minSample }} 条记录才具备对照意义，未达到时仅展示、不作结论。
        </p>
      </div>
    </section>

    <!-- 最近复习记录 -->
    <section class="rounded-2xl border border-border bg-surface p-5 text-sm">
      <div class="mb-3 flex items-center justify-between">
        <h2 class="text-base font-semibold">最近复习</h2>
        <RouterLink to="/history" class="text-primary underline-offset-4 hover:underline">查看全部</RouterLink>
      </div>
      <p v-if="recentLogs.length === 0" class="text-muted">还没有复习记录。</p>
      <ul v-else class="divide-y divide-border">
        <li v-for="log in recentLogs" :key="log.id" class="flex flex-wrap items-center gap-3 py-2">
          <span class="w-14 rounded-full bg-surface-muted px-2 py-0.5 text-center text-xs text-text">
            {{ GRADE_LABELS[log.grade] }}
          </span>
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
