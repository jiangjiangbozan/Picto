<script setup lang="ts">
// 成绩趋势页（/exam/trend）：把多次机考作答画成 band 折线、分项提升与题型正确率，
// 并显示与目标分的差距。只在已提交的整套作答之间比较，错题重练卷不参与（题量不可比）。
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElButton, ElEmpty, ElOption, ElSelect, ElTag } from 'element-plus'
import type { ExamAttempt } from '@/models/exam'
import { accuracyByKind } from '@/core/examWrong'
import { bandGap, buildTrend, moduleProgress } from '@/core/examTrend'
import { examService } from '@/services/examService'
import { settingsService } from '@/services/settingsService'
import { formatMonthDay } from '@/utils/datetime'
import TrendChart from '@/components/exam/TrendChart.vue'

const router = useRouter()
const loading = ref(true)
const attempts = ref<ExamAttempt[]>([])
const targetBand = ref(7)
const BAND_OPTIONS = [5, 5.5, 6, 6.5, 7, 7.5, 8, 8.5]

const trend = computed(() => buildTrend(attempts.value))
const gap = computed(() => bandGap(trend.value, targetBand.value))
const progress = computed(() => moduleProgress(trend.value))
const kindRows = computed(() => accuracyByKind(attempts.value))

async function load(): Promise<void> {
  loading.value = true
  try {
    const [rows, target] = await Promise.all([examService.listAllAttempts(), settingsService.getTargetBand()])
    attempts.value = rows
    targetBand.value = target
  } finally {
    loading.value = false
  }
}

async function onTargetChange(value: number): Promise<void> {
  await settingsService.setTargetBand(value)
}

function gapText(): string {
  const value = gap.value.gap
  if (value === null) return '还没有可比较的成绩'
  if (value >= 0) return `已达标，高出 ${value} 分`
  return `还差 ${Math.abs(value)} 分`
}

function accuracyType(accuracy: number): 'success' | 'warning' | 'danger' {
  if (accuracy >= 80) return 'success'
  return accuracy >= 60 ? 'warning' : 'danger'
}

onMounted(() => {
  void load()
})
</script>

<template>
  <div class="space-y-4 pb-8">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <ElButton text size="small" @click="router.push('/exam')">返回套题列表</ElButton>
        <h1 class="text-lg font-semibold text-text">成绩趋势</h1>
        <p class="mt-1 text-xs text-muted">只统计听力与阅读的自动评分；写作口语不自动评分，因此不进折线。</p>
      </div>
      <div class="flex items-center gap-2 text-xs text-muted">
        <span>目标分</span>
        <ElSelect :model-value="targetBand" size="small" class="w-24" @update:model-value="onTargetChange">
          <ElOption v-for="band in BAND_OPTIONS" :key="band" :label="String(band)" :value="band" />
        </ElSelect>
      </div>
    </div>

    <p v-if="loading" class="text-sm text-muted">正在汇总作答记录…</p>

    <ElEmpty v-else-if="trend.length === 0" description="还没有已交卷的整套作答">
      <ElButton type="primary" @click="router.push('/exam')">去做一套</ElButton>
    </ElEmpty>

    <template v-else>
      <div class="grid gap-3 sm:grid-cols-3">
        <div class="rounded-card border border-border bg-surface p-4 shadow-card">
          <p class="text-xs text-muted">最近一次（听力+阅读均分）</p>
          <p class="mt-1 font-mono text-2xl font-bold text-text">{{ gap.latest ?? '—' }}</p>
          <ElTag class="mt-2" size="small" :type="gap.reached ? 'success' : 'warning'">{{ gapText() }}</ElTag>
        </div>
        <div class="rounded-card border border-border bg-surface p-4 shadow-card">
          <p class="text-xs text-muted">历次均分</p>
          <p class="mt-1 font-mono text-2xl font-bold text-text">{{ gap.average ?? '—' }}</p>
          <p class="mt-2 text-xs text-muted">共 {{ trend.length }} 次整套作答</p>
        </div>
        <div class="rounded-card border border-border bg-surface p-4 shadow-card">
          <p class="text-xs text-muted">分项变化（首次 → 最近）</p>
          <p v-for="row in progress" :key="row.module" class="mt-1 text-sm text-text">
            {{ row.label }}：{{ row.latestBand ?? '—' }}
            <span class="text-xs text-muted">
              · {{ row.delta === null ? '至少两次才有对比' : row.delta >= 0 ? `+${row.delta}` : row.delta }}
            </span>
          </p>
        </div>
      </div>

      <div class="rounded-card border border-border bg-surface p-4 shadow-card">
        <h2 class="mb-2 text-sm font-semibold text-text">band 走势</h2>
        <TrendChart :points="trend" />
      </div>

      <div class="rounded-card border border-border bg-surface p-4 shadow-card">
        <h2 class="mb-2 text-sm font-semibold text-text">题型正确率（越低越该先补）</h2>
        <p v-if="kindRows.length === 0" class="text-xs text-muted">还没有客观题记录。</p>
        <ul v-else class="space-y-2">
          <li v-for="row in kindRows" :key="`${row.module}-${row.kind}`" class="text-xs">
            <div class="flex items-center justify-between gap-2">
              <span class="text-text">{{ row.moduleLabel }} · {{ row.kindLabel }}</span>
              <span class="text-muted">{{ row.correct }}/{{ row.total }} · {{ row.accuracy }}%</span>
            </div>
            <div class="mt-1 h-1.5 overflow-hidden rounded-full bg-surface-muted">
              <div
                class="h-full rounded-full"
                :style="{
                  width: `${row.accuracy}%`,
                  backgroundColor:
                    row.accuracy >= 80 ? 'var(--c-success)' : row.accuracy >= 60 ? 'var(--c-warn)' : 'var(--c-danger)',
                }"
              />
            </div>
            <ElTag v-if="row.accuracy < 60" class="mt-1" size="small" :type="accuracyType(row.accuracy)">
              重点补
            </ElTag>
          </li>
        </ul>
      </div>

      <div class="rounded-card border border-border bg-surface p-4 shadow-card">
        <h2 class="mb-2 text-sm font-semibold text-text">作答记录</h2>
        <ul class="divide-y divide-divider">
          <li v-for="point in [...trend].reverse()" :key="point.attemptId" class="flex flex-wrap items-center gap-2 py-2 text-xs">
            <span class="w-16 shrink-0 text-muted">{{ formatMonthDay(point.submittedAt) }}</span>
            <span class="min-w-0 flex-1 truncate text-text">{{ point.paperTitle }}</span>
            <span class="text-muted">听 {{ point.listeningBand ?? '—' }}</span>
            <span class="text-muted">读 {{ point.readingBand ?? '—' }}</span>
            <span class="text-muted">{{ point.accuracy }}%</span>
            <ElButton text size="small" @click="router.push(`/exam/report/${point.attemptId}`)">成绩单</ElButton>
          </li>
        </ul>
      </div>
    </template>
  </div>
</template>
