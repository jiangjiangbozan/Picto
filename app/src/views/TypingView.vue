<script setup lang="ts">
/**
 * @description 打字练习入口（第七阶段）：目标速度设置 + 单词/文章两种模式 + 累计统计。
 * 练习记录独立于 SRS，进入练习页后实时显示速度与准确率。
 */
import {
  ElAlert,
  ElButton,
  ElCard,
  ElInputNumber,
  ElMessage,
  ElStatistic,
  ElTag,
} from 'element-plus'
import { onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { errorSuggestion } from '@/core/typing'
import type { TypingLog, TypingMode } from '@/models/learning'
import { settingsService } from '@/services/settingsService'
import { typingService, type TypingTotals } from '@/services/typingService'
import { formatClock, formatMonthDay } from '@/utils/datetime'

const MODE_LABELS: Record<TypingMode, string> = { word: '单词', article: '文章' }

const goal = ref(30)
const totals = ref<TypingTotals | null>(null)
const recentLogs = ref<TypingLog[]>([])

onMounted(async () => {
  const [goalValue, nextTotals, recent] = await Promise.all([
    settingsService.getTypingGoalWpm(),
    typingService.getTotals(),
    typingService.listRecent(5),
  ])
  goal.value = goalValue
  totals.value = nextTotals
  recentLogs.value = recent
})

async function saveGoal(): Promise<void> {
  const bounded = Math.min(300, Math.max(1, Math.round(goal.value)))
  goal.value = bounded
  await settingsService.setTypingGoalWpm(bounded)
  ElMessage.success(`目标速度已保存为 ${bounded} WPM`)
}

function accuracyText(accuracy: number): string {
  return `${Math.round(accuracy * 100)}%`
}

function accuracyPercent(accuracy: number): number {
  return Math.round(accuracy * 100)
}

function errorCharText(char: string): string {
  return char === ' ' ? '空格' : char
}
</script>

<template>
  <div class="flex flex-col gap-6">
    <div class="flex items-center justify-between">
      <h1 class="text-xl font-bold">打字练习</h1>
      <RouterLink to="/" class="no-underline">
        <el-button link type="primary">返回首页</el-button>
      </RouterLink>
    </div>

    <section class="rounded-2xl border border-border bg-surface p-5 text-sm">
      <h2 class="mb-2 text-base font-semibold">目标速度</h2>
      <div class="flex flex-wrap items-center gap-2">
        <el-input-number v-model="goal" :min="1" :max="300" aria-label="目标打字速度（每分钟词数）" />
        <span class="text-muted">词 / 分钟（WPM）</span>
        <el-button type="primary" @click="saveGoal">保存</el-button>
      </div>
      <p class="mt-2 text-muted">练习页会实时显示速度与准确率，并在结束时对比目标。</p>
    </section>

    <section class="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <RouterLink to="/typing/word" class="no-underline">
        <el-card shadow="hover">
          <h2 class="mb-1 text-base font-semibold">单词模式</h2>
          <p class="text-sm text-muted">按中文释义打出英文单词，覆盖式逐字着色，每轮 10 词。</p>
        </el-card>
      </RouterLink>
      <RouterLink to="/typing/article" class="no-underline">
        <el-card shadow="hover">
          <h2 class="mb-1 text-base font-semibold">文章模式</h2>
          <p class="text-sm text-muted">对着原文直接打字，覆盖式逐字着色，支持空格与标点。</p>
        </el-card>
      </RouterLink>
    </section>

    <section v-if="totals" class="rounded-2xl border border-border bg-surface p-5 text-sm">
      <h2 class="mb-3 text-base font-semibold">累计统计</h2>
      <div class="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <el-statistic title="练习次数" :value="totals.total" />
        <el-statistic title="最快 WPM" :value="totals.bestWpm" />
        <el-statistic title="平均 WPM" :value="totals.avgWpm" />
        <el-statistic title="平均准确率（%）" :value="accuracyPercent(totals.avgAccuracy)" />
      </div>

      <template v-if="totals.topErrors.length > 0">
        <p class="mt-3 mb-2 text-muted">
          常错字符：
          <el-tag v-for="item in totals.topErrors" :key="item.char" size="small" effect="plain" class="mr-1">
            {{ errorCharText(item.char) }} ×{{ item.count }}
          </el-tag>
        </p>
        <el-alert type="warning" :closable="false" show-icon :title="errorSuggestion(totals.topErrors[0]!.char)" />
      </template>

      <h3 v-if="recentLogs.length > 0" class="mt-5 mb-2 text-sm font-semibold">最近练习</h3>
      <ul class="divide-y divide-border">
        <li v-for="log in recentLogs" :key="log.id" class="flex flex-wrap items-center gap-3 py-2">
          <el-tag size="small" effect="plain">{{ MODE_LABELS[log.mode] }}</el-tag>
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
