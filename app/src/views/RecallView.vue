<script setup lang="ts">
/**
 * @description 回忆检查页（PRD 10.2）：学习满 24 小时 / 7 天后各检查一次记忆留存，
 * 结果独立于 SRS，不改变卡片排期，是图像价值实验的核心证据。
 * 流程：看词尝试回忆 → 揭示释义 → 记得 / 不记得 → 下一项；页脚展示本批与累计正确率。
 */
import { computed, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { recallService, type RecallCheck, type RecallStageStats } from '@/services/recallService'
import { speakEnglish } from '@/utils/speech'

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

function onReplay(): void {
  if (current.value) speakEnglish(current.value.entry.lemma)
}

function stageLabel(stage: '24h' | '7d'): string {
  return stage === '24h' ? '学习满 24 小时' : '学习满 7 天'
}

function percent(value: number): string {
  return `${Math.round(value * 100)}%`
}
</script>

<template>
  <div class="flex flex-col gap-6">
    <div class="flex items-center justify-between">
      <h1 class="text-xl font-bold">回忆检查</h1>
      <RouterLink to="/" class="text-sm text-muted underline-offset-4 hover:underline">返回首页</RouterLink>
    </div>

    <!-- 全部完成 -->
    <section
      v-if="checks.length > 0 && cursor >= checks.length"
      class="rounded-2xl border border-border bg-surface p-8 text-center"
    >
      <h2 class="mb-2 text-lg font-semibold">本轮检查完成</h2>
      <p class="text-sm text-muted">
        本批 {{ batchTotal }} 个，记得 {{ batchRecalled }} 个（{{ percent(batchAccuracy) }}）
      </p>
    </section>

    <!-- 无到期项 -->
    <section v-else-if="checks.length === 0" class="rounded-2xl border border-border bg-surface p-8 text-center">
      <h2 class="mb-2 text-lg font-semibold">暂无到期检查</h2>
      <p class="text-sm text-muted">
        学习满 24 小时或 7 天后会出现在这里。回忆结果不影响复习排期，仅用于统计记忆留存。
      </p>
    </section>

    <!-- 检查中 -->
    <section v-else-if="current" class="rounded-2xl border border-border bg-surface p-6">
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
          <button
            type="button"
            class="rounded-lg border border-border bg-surface-muted px-2.5 py-1.5 text-xs text-text transition-colors duration-200 hover:border-primary"
            @click="onReplay"
          >
            发音
          </button>
        </div>
        <p v-if="current.entry.phonetic" class="text-sm text-muted">{{ current.entry.phonetic.uk ?? current.entry.phonetic.us }}</p>
      </div>

      <div v-if="revealed" class="mb-6 rounded-lg bg-surface-muted p-4 text-center">
        <p class="text-lg font-semibold">{{ current.entry.meaningZh }}</p>
        <p v-if="current.entry.example" class="mt-2 text-sm italic text-muted">{{ current.entry.example }}</p>
      </div>
      <div v-else class="mb-6 rounded-lg bg-surface-muted p-4 text-center text-sm text-muted">
        回忆起来了吗？点击下方“揭示释义”核对
      </div>

      <div v-if="!revealed" class="flex justify-center">
        <button
          type="button"
          class="rounded-xl bg-primary px-8 py-3 text-base font-semibold text-white transition-colors duration-200 hover:bg-primary-hover"
          @click="revealed = true"
        >
          揭示释义
        </button>
      </div>
      <div v-else class="flex justify-center gap-3">
        <button
          type="button"
          class="rounded-xl border border-border bg-surface-muted px-8 py-3 text-base font-semibold text-text transition-colors duration-200 hover:border-primary"
          @click="submit(false)"
        >
          不记得
        </button>
        <button
          type="button"
          class="rounded-xl bg-primary px-8 py-3 text-base font-semibold text-white transition-colors duration-200 hover:bg-primary-hover"
          @click="submit(true)"
        >
          记得
        </button>
      </div>
    </section>

    <!-- 累计统计 -->
    <section v-if="stats" class="rounded-2xl border border-border bg-surface p-5 text-sm">
      <h2 class="mb-3 text-base font-semibold">累计统计</h2>
      <div class="grid grid-cols-2 gap-4">
        <div>
          <p class="text-muted">24 小时留存</p>
          <p class="mt-1 font-semibold text-text">
            {{ stats['24h'].recalled }}/{{ stats['24h'].total }}
            <span v-if="stats['24h'].total > 0" class="ml-2 text-muted">{{ percent(stats['24h'].accuracy) }}</span>
          </p>
        </div>
        <div>
          <p class="text-muted">7 天留存</p>
          <p class="mt-1 font-semibold text-text">
            {{ stats['7d'].recalled }}/{{ stats['7d'].total }}
            <span v-if="stats['7d'].total > 0" class="ml-2 text-muted">{{ percent(stats['7d'].accuracy) }}</span>
          </p>
        </div>
      </div>
      <p class="mt-3 text-xs text-muted">回忆结果仅用于统计，不会改变卡片复习排期。</p>
    </section>
  </div>
</template>
