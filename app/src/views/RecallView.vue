<script setup lang="ts">
/**
 * @description 回忆检查页（PRD 10.2）：学习满 24 小时 / 7 天后各检查一次记忆留存，
 * 结果独立于 SRS，不改变卡片排期，是图像价值实验的核心证据。
 * 流程：看词尝试回忆 → 揭示释义 → 记得 / 不记得 → 下一项；页脚展示本批与累计正确率。
 */
import { Headset } from '@element-plus/icons-vue'
import { ElButton, ElEmpty, ElProgress, ElResult } from 'element-plus'
import { computed, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { recallService, type RecallCheck, type RecallStageStats } from '@/services/recallService'
import { playWordPronunciation } from '@/utils/pronunciation'
import { speakEnglish } from '@/utils/speech'
import { warnSpeechFallback } from '@/utils/speechNotice'

const checks = ref<RecallCheck[]>([])
const cursor = ref(0)
const revealed = ref(false)
const stats = ref<Record<'24h' | '7d', RecallStageStats> | null>(null)
const batchTotal = ref(0)
const batchRecalled = ref(0)

const current = computed(() => checks.value[cursor.value])
const batchAccuracy = computed(() => (batchTotal.value === 0 ? 0 : batchRecalled.value / batchTotal.value))

onMounted(async () => {
  const now = Date.now()
  const [due, currentStats] = await Promise.all([recallService.getDueChecks(now), recallService.getStats()])
  checks.value = due
  stats.value = currentStats
})

async function submit(recalled: boolean): Promise<void> {
  const item = current.value
  if (!item) return
  await recallService.record(item.entry.id, item.stage, recalled, item.firstReviewedAt)
  batchTotal.value += 1
  if (recalled) batchRecalled.value += 1
  stats.value = await recallService.getStats()
  revealed.value = false
  cursor.value += 1
}

async function onReplay(): Promise<void> {
  if (!current.value) return
  if (await playWordPronunciation(current.value.entry.lemma)) return
  warnSpeechFallback()
  speakEnglish(current.value.entry.lemma)
}

function stageLabel(stage: '24h' | '7d'): string {
  return stage === '24h' ? '学习满 24 小时' : '学习满 7 天'
}

function percent(value: number): string {
  return `${Math.round(value * 100)}%`
}

function accuracyPercent(stageStats: RecallStageStats): number {
  return Math.round(stageStats.accuracy * 100)
}
</script>

<template>
  <div class="flex flex-col gap-6">
    <div class="flex items-center justify-between">
      <h1 class="type-h1">回忆检查</h1>
      <RouterLink to="/" class="no-underline">
        <el-button link type="primary">返回首页</el-button>
      </RouterLink>
    </div>

    <!-- 全部完成 -->
    <section v-if="checks.length > 0 && cursor >= checks.length" class="rounded-card border border-border bg-surface p-8">
      <el-result icon="success" title="本轮检查完成">
        <template #sub-title>
          <p class="text-sm text-muted">本批 {{ batchTotal }} 个，记得 {{ batchRecalled }} 个（{{ percent(batchAccuracy) }}）</p>
        </template>
      </el-result>
    </section>

    <!-- 无到期项 -->
    <section v-else-if="checks.length === 0" class="rounded-card border border-border bg-surface p-8">
      <el-empty description="暂无到期检查。学习满 24 小时或 7 天后会出现在这里，回忆结果不影响复习排期。" />
    </section>

    <!-- 检查中 -->
    <section v-else-if="current" class="rounded-card border border-border bg-surface p-6">
      <div class="mb-4 flex items-center justify-between text-xs text-muted">
        <span>
          第 {{ cursor + 1 }} / {{ checks.length }} 项 ·
          {{ stageLabel(current.stage) }}
        </span>
        <span>先在心里回忆词义，再揭示答案</span>
      </div>

      <div class="mb-6 text-center">
        <div class="mb-2 flex items-center justify-center gap-3">
          <span class="text-3xl font-bold">{{ current.entry.lemma }}</span>
          <el-button :icon="Headset" size="small" @click="onReplay">发音</el-button>
        </div>
        <p v-if="current.entry.phonetic" class="text-sm text-muted">{{ current.entry.phonetic.uk ?? current.entry.phonetic.us }}</p>
      </div>

      <div v-if="revealed" class="mb-6 rounded-control bg-surface-muted p-4 text-center">
        <p class="text-lg font-semibold">{{ current.entry.meaningZh }}</p>
        <p v-if="current.entry.example" class="mt-2 text-sm italic text-muted">{{ current.entry.example }}</p>
      </div>
      <div v-else class="mb-6 rounded-control bg-surface-muted p-4 text-center text-sm text-muted">
        回忆起来了吗？点击下方“揭示释义”核对
      </div>

      <div v-if="!revealed" class="flex justify-center">
        <el-button type="primary" size="large" @click="revealed = true">揭示释义</el-button>
      </div>
      <div v-else class="flex justify-center gap-3">
        <el-button size="large" @click="submit(false)">不记得</el-button>
        <el-button type="primary" size="large" @click="submit(true)">记得</el-button>
      </div>
    </section>

    <!-- 累计统计 -->
    <section v-if="stats" class="rounded-card border border-border bg-surface p-5 text-sm">
      <h2 class="mb-3 text-base font-semibold">累计统计</h2>
      <div class="space-y-3">
        <div>
          <p class="mb-1 text-muted">
            24 小时留存：{{ stats['24h'].recalled }}/{{ stats['24h'].total }}
            <span v-if="stats['24h'].total > 0" class="ml-2">{{ percent(stats['24h'].accuracy) }}</span>
          </p>
          <el-progress :percentage="accuracyPercent(stats['24h'])" :stroke-width="8" />
        </div>
        <div>
          <p class="mb-1 text-muted">
            7 天留存：{{ stats['7d'].recalled }}/{{ stats['7d'].total }}
            <span v-if="stats['7d'].total > 0" class="ml-2">{{ percent(stats['7d'].accuracy) }}</span>
          </p>
          <el-progress :percentage="accuracyPercent(stats['7d'])" :stroke-width="8" />
        </div>
      </div>
      <p class="mt-3 text-xs text-muted">回忆结果仅用于统计，不会改变卡片复习排期。</p>
    </section>
  </div>
</template>
