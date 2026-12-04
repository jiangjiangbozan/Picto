<script setup lang="ts">
/**
 * @description 打字练习入口（第七阶段）：目标速度设置 + 单词/文章两种模式 + 累计统计。
 * 练习记录独立于 SRS，进入练习页后实时显示速度与准确率。
 */
import { onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import type { TypingLog, TypingMode } from '@/models/learning'
import { errorSuggestion } from '@/core/typing'
import { settingsService } from '@/services/settingsService'
import { typingService, type TypingTotals } from '@/services/typingService'
import { formatClock, formatMonthDay } from '@/utils/datetime'

const MODE_LABELS: Record<TypingMode, string> = { word: '单词', article: '文章' }

const goal = ref(0)
const goalInput = ref('')
const saved = ref(false)
const totals = ref<TypingTotals | null>(null)
const recentLogs = ref<TypingLog[]>([])

onMounted(async () => {
  const [goalValue, nextTotals, recent] = await Promise.all([
    settingsService.getTypingGoalWpm(),
    typingService.getTotals(),
    typingService.listRecent(5),
  ])
  goal.value = goalValue
  goalInput.value = String(goalValue)
  totals.value = nextTotals
  recentLogs.value = recent
})

async function saveGoal(): Promise<void> {
  const parsed = Number.parseInt(goalInput.value, 10)
  if (!Number.isFinite(parsed) || parsed <= 0) {
    goalInput.value = String(goal.value)
    return
  }
  await settingsService.setTypingGoalWpm(parsed)
  goal.value = parsed
  saved.value = true
  window.setTimeout(() => {
    saved.value = false
  }, 1500)
}

function accuracyText(accuracy: number): string {
  return `${Math.round(accuracy * 100)}%`
}
</script>

<template>
  <div class="flex flex-col gap-6">
    <div class="flex items-center justify-between">
      <h1 class="text-xl font-bold">打字练习</h1>
      <RouterLink to="/" class="text-sm text-muted underline-offset-4 hover:underline">返回首页</RouterLink>
    </div>

    <section class="rounded-2xl border border-border bg-surface p-5 text-sm">
      <h2 class="mb-2 text-base font-semibold">目标速度</h2>
      <div class="flex flex-wrap items-center gap-2">
        <input
          v-model="goalInput"
          type="number"
          min="1"
          class="w-24 rounded-lg border border-border bg-surface-muted px-3 py-2 text-sm text-text"
          aria-label="目标打字速度（每分钟词数）"
        />
        <span class="text-muted">词 / 分钟（WPM）</span>
        <button
          type="button"
          class="rounded-lg border border-border bg-surface-muted px-4 py-2 text-sm text-text transition-colors duration-200 hover:border-primary"
          @click="saveGoal"
        >
          保存
        </button>
        <span v-if="saved" class="text-success">已保存</span>
      </div>
      <p class="mt-2 text-muted">练习页会实时显示速度与准确率，并在结束时对比目标。</p>
    </section>

    <section class="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <RouterLink
        to="/typing/word"
        class="rounded-2xl border border-border bg-surface p-5 no-underline transition-colors duration-200 hover:border-primary"
      >
        <h2 class="mb-1 text-base font-semibold text-text">单词模式</h2>
        <p class="text-sm text-muted">按中文释义打出英文单词，覆盖式逐字着色，每轮 10 词。</p>
      </RouterLink>
      <RouterLink
        to="/typing/article"
        class="rounded-2xl border border-border bg-surface p-5 no-underline transition-colors duration-200 hover:border-primary"
      >
        <h2 class="mb-1 text-base font-semibold text-text">文章模式</h2>
        <p class="text-sm text-muted">对着原文直接打字，覆盖式逐字着色，支持空格与标点。</p>
      </RouterLink>
    </section>

    <section v-if="totals" class="rounded-2xl border border-border bg-surface p-5 text-sm">
      <h2 class="mb-3 text-base font-semibold">累计统计</h2>
      <div class="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div>
          <p class="text-2xl font-bold text-text">{{ totals.total }}</p>
          <p class="text-muted">练习次数</p>
        </div>
        <div>
          <p class="text-2xl font-bold text-text">{{ totals.bestWpm }}</p>
          <p class="text-muted">最快 WPM</p>
        </div>
        <div>
          <p class="text-2xl font-bold text-text">{{ totals.avgWpm }}</p>
          <p class="text-muted">平均 WPM</p>
        </div>
        <div>
          <p class="text-2xl font-bold text-text">{{ accuracyText(totals.avgAccuracy) }}</p>
          <p class="text-muted">平均准确率</p>
        </div>
      </div>

      <p v-if="totals.topErrors.length > 0" class="mb-1 text-muted">
        常错字符：
        <span v-for="(item, index) in totals.topErrors" :key="item.char" class="text-text">
          {{ item.char === ' ' ? '空格' : item.char }} ×{{ item.count }}<span v-if="index < totals.topErrors.length - 1">、</span>
        </span>
      </p>
      <p v-if="totals.topErrors.length > 0" class="mb-2 text-warn">{{ errorSuggestion(totals.topErrors[0]!.char) }}</p>

      <h3 v-if="recentLogs.length > 0" class="mt-5 mb-2 text-sm font-semibold">最近练习</h3>
      <ul class="divide-y divide-border">
        <li v-for="log in recentLogs" :key="log.id" class="flex flex-wrap items-center gap-3 py-2">
          <span class="font-semibold text-text">{{ MODE_LABELS[log.mode] }}</span>
          <span class="text-muted">
            {{ log.wpm }} WPM · 准确率 {{ accuracyText(log.accuracy) }}
          </span>
          <span class="ml-auto text-xs text-muted">
            {{ formatMonthDay(log.createdAt) }} {{ formatClock(log.createdAt) }}
          </span>
        </li>
      </ul>
    </section>
  </div>
</template>
