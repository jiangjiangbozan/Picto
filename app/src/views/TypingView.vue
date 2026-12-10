<script setup lang="ts">
/**
 * @description 打字练习入口（第七阶段）：目标速度设置 + 单词/文章两种模式 + 累计统计。
 * 练习记录独立于 SRS，进入练习页后实时显示速度与准确率。
 */
import { ElAlert, ElButton, ElInputNumber, ElMessage, ElSwitch, ElTag } from 'element-plus'
import { onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { errorSuggestion } from '@/core/typing'
import type { TypingLog, TypingMode } from '@/models/learning'
import { settingsService } from '@/services/settingsService'
import { typingService, type TypingTotals } from '@/services/typingService'
import { formatClock, formatMonthDay } from '@/utils/datetime'
import UiMetric from '@/components/ui/UiMetric.vue'
import UiPanel from '@/components/ui/UiPanel.vue'
import UiSectionTitle from '@/components/ui/UiSectionTitle.vue'
import UiStatusPill from '@/components/ui/UiStatusPill.vue'

const MODE_LABELS: Record<TypingMode, string> = { word: '单词', article: '文章' }

const goal = ref(30)
const durationMinutes = ref(30)
const racerEnabled = ref(true)
const totals = ref<TypingTotals | null>(null)
const recentLogs = ref<TypingLog[]>([])

onMounted(async () => {
  const [goalValue, durationValue, racerValue, nextTotals, recent] = await Promise.all([
    settingsService.getTypingGoalWpm(),
    settingsService.getTypingDurationMinutes(),
    settingsService.getTypingRacerEnabled(),
    typingService.getTotals(),
    typingService.listRecent(5),
  ])
  goal.value = goalValue
  durationMinutes.value = durationValue
  racerEnabled.value = racerValue
  totals.value = nextTotals
  recentLogs.value = recent
})

async function saveGoal(): Promise<void> {
  const bounded = Math.min(300, Math.max(1, Math.round(goal.value)))
  goal.value = bounded
  await settingsService.setTypingGoalWpm(bounded)
  await settingsService.setTypingDurationMinutes(durationMinutes.value)
  await settingsService.setTypingRacerEnabled(racerEnabled.value)
  ElMessage.success(`已保存：目标 ${bounded} WPM · 时长上限 ${durationMinutes.value} 分钟 · 竞速${racerEnabled.value ? '开' : '关'}`)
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

    <UiPanel class="text-sm">
      <UiSectionTitle title="练习设置" description="目标、时长与对手强度；保存后对文章模式生效" />
      <div class="flex flex-wrap items-center gap-4">
        <div class="flex items-center gap-2">
          <span class="text-text">目标速度</span>
          <el-input-number v-model="goal" :min="1" :max="300" aria-label="目标打字速度（每分钟词数）" />
          <span class="text-muted">WPM</span>
        </div>
        <div class="flex items-center gap-2">
          <span class="text-text">单轮时长上限</span>
          <el-input-number v-model="durationMinutes" :min="1" :max="60" aria-label="单轮时长上限（分钟）" />
          <span class="text-muted">分钟（到时自动结算，最长 60）</span>
        </div>
        <div class="flex items-center gap-2">
          <el-switch v-model="racerEnabled" aria-label="竞速追赶模式开关" />
          <span class="text-text">竞速追赶（对手按目标 +10 WPM 起步，会随你的速度与差距动态追赶）</span>
        </div>
        <el-button type="primary" @click="saveGoal">保存</el-button>
      </div>
      <p class="mt-2 text-muted">
        文章模式提供雅思风格长文，打完或到时自动结算。对手从目标 +10 WPM 起步：你领先时它加速追赶，你停手时它照常前进；
        上下两条泳道分别显示双方进度，配速员会按局面给一句提示，并估算它还有多久追上。
      </p>
    </UiPanel>

    <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <RouterLink to="/typing/word" class="no-underline">
        <UiPanel hoverable class="h-full">
          <h2 class="mb-1 text-base font-semibold">单词模式</h2>
          <p class="text-sm text-muted">按中文释义打出英文单词，覆盖式逐字着色，每轮 10 词。</p>
        </UiPanel>
      </RouterLink>
      <RouterLink to="/typing/article" class="no-underline">
        <UiPanel hoverable class="h-full">
          <div class="mb-1 flex items-center gap-2">
            <h2 class="text-base font-semibold">文章模式</h2>
            <UiStatusPill label="动态竞速" tone="info" />
          </div>
          <p class="text-sm text-muted">对着原文直接打字，覆盖式逐字着色，支持空格与标点。</p>
        </UiPanel>
      </RouterLink>
    </div>

    <UiPanel v-if="totals" class="text-sm">
      <UiSectionTitle title="累计统计" description="最近练习与常错字符" />
      <div class="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <UiMetric label="练习次数" :value="totals.total" />
        <UiMetric label="最快 WPM" :value="totals.bestWpm" />
        <UiMetric label="平均 WPM" :value="totals.avgWpm" />
        <UiMetric label="平均准确率" :value="accuracyPercent(totals.avgAccuracy)" unit="%" />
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
    </UiPanel>
  </div>
</template>
