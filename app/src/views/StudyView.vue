<script setup lang="ts">
// 学习页（PRD 4.3 / 5.3）：
// 进入即创建或恢复会话；刷新 / 重新打开时若存在未结束会话，提示“继续上次学习 / 重新开始”。
// 键盘快捷键：Space 翻面、1/2/3 评分（翻面后）、R 重播发音；输入框聚焦时不生效（PRD 6.1）。
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import StudyCard from '@/components/study/StudyCard.vue'
import type { SessionMode } from '@/models/learning'
import { notebookService } from '@/services/notebookService'
import { settingsService } from '@/services/settingsService'
import { studyService } from '@/services/studyService'
import { useStudyStore } from '@/stores/study'
import { formatClock, formatMonthDay } from '@/utils/datetime'
import { speakEnglish } from '@/utils/speech'

const route = useRoute()
const router = useRouter()
const store = useStudyStore()

const SESSION_MODES: readonly SessionMode[] = ['new', 'review', 'mixed', 'light']

const modeLabels: Record<SessionMode, string> = {
  mixed: '今日学习',
  review: '今日复习',
  new: '今日新词',
  light: '轻量学习',
}

const modeLabel = computed(() => (store.session ? modeLabels[store.session.mode] : '学习'))

function requestedMode(): SessionMode {
  const raw = route.query.mode
  return typeof raw === 'string' && SESSION_MODES.includes(raw as SessionMode) ? (raw as SessionMode) : 'mixed'
}

function onExit(): void {
  // 会话保持未结束状态，下次进入会提示“继续上次学习”（PRD 5.3 恢复规则）。
  router.push('/')
}

function onReplay(): void {
  const entry = store.currentEntry
  if (entry) speakEnglish(entry.lemma)
}

// 生词本：本轮会话内记录已入本的词条，避免重复点击（PRD 0.x P1 生词本入口）。
const notebookEntryIds = ref(new Set<string>())
const notebookBusy = ref(false)

async function onAddToNotebook(): Promise<void> {
  const entry = store.currentEntry
  if (!entry || notebookBusy.value || notebookEntryIds.value.has(entry.id)) return
  notebookBusy.value = true
  try {
    if (!(await notebookService.hasEntry(entry.id))) {
      await notebookService.addFromEntry(entry, 'manual')
    }
    const next = new Set(notebookEntryIds.value)
    next.add(entry.id)
    notebookEntryIds.value = next
  } finally {
    notebookBusy.value = false
  }
}

function onKeydown(event: KeyboardEvent): void {
  const target = event.target
  if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) return
  if (event.code === 'Space') {
    event.preventDefault()
    store.flip()
    return
  }
  if (event.key === 'r' || event.key === 'R') {
    onReplay()
    return
  }
  if (store.phase === 'active' && store.flipped && !store.busy) {
    if (event.key === '1') store.grade(1)
    else if (event.key === '2') store.grade(2)
    else if (event.key === '3') store.grade(3)
  }
}

// 图片开关（PRD 4.6：用户可关闭图片节省流量），学习页挂载时读取一次。
const showImage = ref(true)

// 小结展示下一次复习时间（PRD 4.2）：到期未复习优先，其次最近一次未来到期。
const nextDue = ref<{ dueAt: number; count: number } | null>(null)
const overdueCount = ref(0)

watch(
  () => store.phase,
  async (phase) => {
    if (phase !== 'finished') return
    const now = Date.now()
    const [upcoming, due] = await Promise.all([studyService.getUpcomingDueCards(now), studyService.getDueCounts(now)])
    overdueCount.value = due.learning + due.review
    if (upcoming.length === 0) {
      nextDue.value = null
      return
    }
    const earliest = upcoming.reduce((min, item) => Math.min(min, item.dueAt), upcoming[0]!.dueAt)
    nextDue.value = { dueAt: earliest, count: upcoming.length }
  },
)

onMounted(async () => {
  window.addEventListener('keydown', onKeydown)
  showImage.value = await settingsService.getImagesEnabled()
  store.init(requestedMode())
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
})
</script>

<template>
  <!-- 加载中 -->
  <div v-if="store.phase === 'loading'" class="flex justify-center py-16 text-muted">加载中…</div>

  <!-- 中断恢复提示 -->
  <section v-else-if="store.phase === 'pending-resume'" class="space-y-4">
    <h1 class="text-xl font-bold">上次学习还没有结束</h1>
    <p class="text-sm text-muted">可以从中断的位置继续，或者重新开始一轮。</p>
    <div class="flex gap-2">
      <button
        type="button"
        class="flex-1 rounded-lg bg-primary px-4 py-2.5 font-semibold text-white transition-colors duration-200 hover:bg-primary-hover"
        @click="store.chooseResume(true)"
      >
        继续上次学习
      </button>
      <button
        type="button"
        class="flex-1 rounded-lg border border-border bg-surface-muted px-4 py-2.5 font-semibold text-text transition-colors duration-200 hover:border-primary"
        @click="store.chooseResume(false)"
      >
        重新开始
      </button>
    </div>
    <RouterLink to="/" class="inline-block text-sm text-muted underline">返回首页</RouterLink>
  </section>

  <!-- 学习进行中 -->
  <div v-else-if="store.phase === 'active'" class="space-y-4">
    <header class="flex items-center justify-between gap-3">
      <span class="text-sm font-semibold text-muted">{{ modeLabel }}</span>
      <span class="text-sm text-muted">{{ store.progress.done }} / {{ store.progress.total }}</span>
      <button
        type="button"
        class="text-sm text-muted underline transition-colors duration-200 hover:text-text"
        @click="onExit"
      >
        退出
      </button>
    </header>

    <StudyCard
      v-if="store.currentEntry"
      :entry="store.currentEntry"
      :flipped="store.isReviewing || store.flipped"
      :feedback="store.imageFeedback"
      :in-notebook="notebookEntryIds.has(store.currentEntry.id)"
      :show-image="showImage"
      :reviewing="store.isReviewing"
      :can-go-back="store.canGoPrevious"
      :can-postpone="store.canPostpone"
      @flip="store.flip()"
      @grade="store.grade($event)"
      @replay="onReplay"
      @feedback="store.submitImageFeedback($event)"
      @add-to-notebook="onAddToNotebook"
      @previous="store.goPrevious()"
      @postpone="store.postpone()"
      @back-to-current="store.backToCurrent()"
    />

    <p v-if="store.errorMessage" class="text-sm text-danger">{{ store.errorMessage }}</p>
  </div>

  <!-- 空队列 -->
  <section v-else-if="store.phase === 'empty'" class="space-y-4 text-center py-16">
    <h1 class="text-xl font-bold">现在没有可学习的卡片</h1>
    <p class="text-sm text-muted">
      到期卡片都已处理完，新词会在到期的复习之后加入。<br />可以晚点再来看看。
    </p>
    <RouterLink to="/" class="inline-block rounded-lg bg-primary px-6 py-2.5 font-semibold text-white no-underline">
      返回首页
    </RouterLink>
  </section>

  <!-- 一轮完成小结 -->
  <section v-else-if="store.phase === 'finished' && store.summary" class="space-y-5">
    <h1 class="text-xl font-bold">本轮完成 🎉</h1>

    <div class="grid grid-cols-3 gap-3 text-center">
      <div class="rounded-lg border border-danger bg-danger-soft py-3">
        <p class="text-2xl font-bold text-danger">{{ store.summary.counts.again }}</p>
        <p class="text-xs text-muted">忘记</p>
      </div>
      <div class="rounded-lg border border-border bg-surface-muted py-3">
        <p class="text-2xl font-bold">{{ store.summary.counts.good }}</p>
        <p class="text-xs text-muted">认识</p>
      </div>
      <div class="rounded-lg border border-primary bg-primary-soft py-3">
        <p class="text-2xl font-bold text-primary">{{ store.summary.counts.easy }}</p>
        <p class="text-xs text-muted">秒懂</p>
      </div>
    </div>

    <section v-if="store.summary.againEntries.length > 0" class="space-y-2">
      <h2 class="text-sm font-semibold text-muted">忘记的词（10 分钟后重试）</h2>
      <ul class="space-y-1">
        <li v-for="entry in store.summary.againEntries" :key="entry.id" class="flex gap-2 text-sm">
          <span class="font-semibold">{{ entry.lemma }}</span>
          <span class="text-muted">{{ entry.meaningZh }}</span>
        </li>
      </ul>
    </section>

    <section class="rounded-lg bg-surface-muted px-4 py-3 text-sm">
      <p v-if="overdueCount > 0" class="text-text">
        还有 <strong>{{ overdueCount }}</strong> 张到期卡待复习，现在就可以开始。
      </p>
      <p v-else-if="nextDue" class="text-text">
        下一次复习：{{ formatMonthDay(nextDue.dueAt) }} {{ formatClock(nextDue.dueAt) }}
        <span class="text-muted">（共 {{ nextDue.count }} 张到期）</span>
      </p>
      <p v-else class="text-muted">暂无待复习卡片，今天可以休息了。</p>
    </section>

    <RouterLink
      to="/"
      class="block rounded-lg bg-primary px-6 py-2.5 text-center font-semibold text-white no-underline transition-colors duration-200 hover:bg-primary-hover"
    >
      返回首页
    </RouterLink>
  </section>
</template>
