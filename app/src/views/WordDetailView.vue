<script setup lang="ts">
/**
 * @description 词条详情页（PRD 3.1 P0 词条详情）：词形、释义、例句、助记、场景图、
 * 实验分组、SRS 卡片状态与生词本/复习计划操作。图片随全局开关与失败态处理。
 */
import { computed, onMounted, ref, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import type { Card } from '@/models/learning'
import { getEntry, getExperimentGroup } from '@/packs/environment-60'
import { notebookService } from '@/services/notebookService'
import { settingsService } from '@/services/settingsService'
import { studyService } from '@/services/studyService'
import { formatClock, formatMonthDay } from '@/utils/datetime'
import { speakEnglish } from '@/utils/speech'

const route = useRoute()

const entryId = computed(() => String(route.params.id))
const entry = computed(() => getEntry(entryId.value))
const card = ref<Card | undefined>(undefined)
const imagesEnabled = ref(true)
const inNotebook = ref(false)
const inStudyPlan = ref(false)
const imageFailed = ref(false)

onMounted(async () => {
  imagesEnabled.value = await settingsService.getImagesEnabled()
  await loadStates()
})

watch(entryId, async () => {
  imageFailed.value = false
  await loadStates()
})

async function loadStates(): Promise<void> {
  if (!entry.value) return
  card.value = await studyService.getCard(entry.value.id)
  const [hasEntry, planned] = await Promise.all([
    notebookService.hasEntry(entry.value.id),
    notebookService.isInStudyPlan(entry.value.id),
  ])
  inNotebook.value = hasEntry
  inStudyPlan.value = planned
}

async function onAddToNotebook(): Promise<void> {
  if (!entry.value || inNotebook.value) return
  await notebookService.addFromEntry(entry.value, 'manual')
  inNotebook.value = true
}

async function onAddToPlan(): Promise<void> {
  if (!entry.value || inStudyPlan.value) return
  await notebookService.addToStudyPlan(entry.value.id)
  inStudyPlan.value = true
  card.value = await studyService.getCard(entry.value.id)
}

function onReplay(): void {
  if (entry.value) speakEnglish(entry.value.lemma)
}

function cardStateLabel(): string {
  if (!card.value) return '未学习'
  const labels: Record<Card['state'], string> = {
    new: '新词',
    learning: '学习中',
    review: '复习中',
    suspended: '已挂起',
  }
  return labels[card.value.state]
}

function displayDueAt(): string {
  if (!card.value || card.value.dueAt <= 0) return '—'
  return `${formatMonthDay(card.value.dueAt)} ${formatClock(card.value.dueAt)}`
}
</script>

<template>
  <div v-if="!entry" class="flex flex-col gap-4 py-12 text-center">
    <h1 class="text-xl font-bold">词条不存在</h1>
    <p class="text-sm text-muted">该词条不在当前词包中。</p>
    <RouterLink to="/words" class="text-sm text-muted underline">返回词包浏览</RouterLink>
  </div>

  <div v-else class="flex flex-col gap-6">
    <div class="flex items-center justify-between">
      <RouterLink to="/words" class="text-sm text-muted underline-offset-4 hover:underline">
        返回词包浏览
      </RouterLink>
      <span class="text-xs text-muted">实验分组 {{ getExperimentGroup(entry.id) }}</span>
    </div>

    <section class="rounded-2xl border border-border bg-surface p-6">
      <div class="mb-2 flex flex-wrap items-baseline gap-3">
        <h1 class="text-3xl font-bold">{{ entry.lemma }}</h1>
        <span v-if="entry.phonetic" class="text-muted">{{ entry.phonetic.uk ?? entry.phonetic.us }}</span>
        <span class="text-muted">{{ entry.pos }}</span>
        <button
          type="button"
          class="rounded-lg border border-border bg-surface-muted px-3 py-1.5 text-xs text-text transition-colors duration-200 hover:border-primary"
          @click="onReplay"
        >
          播放发音
        </button>
      </div>
      <p class="mb-3 text-xl font-semibold">{{ entry.meaningZh }}</p>

      <div v-if="entry.qualityStatus !== 'accepted'" class="mb-4 inline-block rounded-full bg-warn/15 px-3 py-1 text-xs text-warn">
        内容待人工审核
      </div>

      <!-- 场景图：随全局开关；加载失败显示文案（PRD 4.6 / 10.2）。 -->
      <div v-if="entry.imageFile && imagesEnabled" class="mb-4 overflow-hidden rounded-lg border border-border">
        <img
          v-if="!imageFailed"
          :src="`/assets/images/${entry.imageFile}`"
          :alt="`${entry.lemma} 的场景记忆图`"
          class="h-56 w-full object-cover"
          loading="lazy"
          @error="imageFailed = true"
        />
        <p v-else class="flex h-56 items-center justify-center text-sm text-muted">图片加载失败，不影响学习</p>
      </div>

      <div v-if="entry.mnemonic" class="mb-4 rounded-lg bg-primary-soft px-4 py-3 text-sm">
        {{ entry.mnemonic }}
      </div>

      <div v-if="entry.example" class="mb-4 space-y-1">
        <p class="italic">{{ entry.example }}</p>
        <p v-if="entry.exampleZh" class="text-sm text-muted">{{ entry.exampleZh }}</p>
      </div>

      <div class="flex flex-wrap gap-2">
        <button
          type="button"
          class="rounded-lg border border-primary bg-primary-soft px-4 py-2 text-sm text-primary transition-colors duration-200 hover:bg-primary/20 disabled:cursor-not-allowed disabled:opacity-60"
          :disabled="inNotebook"
          @click="onAddToNotebook"
        >
          {{ inNotebook ? '已在生词本' : '加入生词本' }}
        </button>
        <button
          type="button"
          class="rounded-lg border border-primary bg-primary-soft px-4 py-2 text-sm text-primary transition-colors duration-200 hover:bg-primary/20 disabled:cursor-not-allowed disabled:opacity-60"
          :disabled="inStudyPlan"
          @click="onAddToPlan"
        >
          {{ inStudyPlan ? '已在复习计划中' : '加入复习计划' }}
        </button>
      </div>
    </section>

    <section class="rounded-2xl border border-border bg-surface p-5 text-sm">
      <h2 class="mb-3 text-base font-semibold">学习状态</h2>
      <dl class="grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-3">
        <div>
          <dt class="text-muted">状态</dt>
          <dd class="font-semibold text-text">{{ cardStateLabel() }}</dd>
        </div>
        <div>
          <dt class="text-muted">下次复习</dt>
          <dd class="text-text">{{ displayDueAt() }}</dd>
        </div>
        <div v-if="card">
          <dt class="text-muted">间隔 / 难度</dt>
          <dd class="text-text">
            {{ card.intervalDays }} 天 · {{ card.easeFactor.toFixed(2) }}
          </dd>
        </div>
        <div v-if="card">
          <dt class="text-muted">评分 / 忘记</dt>
          <dd class="text-text">{{ card.reps }} 次 · {{ card.lapses }} 次</dd>
        </div>
      </dl>
    </section>
  </div>
</template>
