<script setup lang="ts">
// 学习页（PRD 4.3 / 5.3）：
// 进入即创建或恢复会话；刷新 / 重新打开时若存在未结束会话，提示“继续上次学习 / 重新开始”。
// 键盘快捷键：Space 翻面、1/2/3 评分（翻面后）、R 重播发音；输入框聚焦时不生效（PRD 6.1）。
import { ElButton, ElEmpty, ElMessage, ElProgress, ElResult, ElSkeleton } from 'element-plus'
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter, RouterLink } from 'vue-router'
import StudyChoiceStep from '@/components/study/StudyChoiceStep.vue'
import StudySpellingStep from '@/components/study/StudySpellingStep.vue'
import StudyCard from '@/components/study/StudyCard.vue'
import { stageLabel, type ReinforcementStage } from '@/core/studyCycle'
import type { SessionMode } from '@/models/learning'
import { notebookService } from '@/services/notebookService'
import { settingsService } from '@/services/settingsService'
import { studyService } from '@/services/studyService'
import { useStudyStore } from '@/stores/study'
import { formatClock, formatMonthDay } from '@/utils/datetime'
import { playWordPronunciation } from '@/utils/pronunciation'
import { getSpeechStatus, shouldWarnMissingEnglishVoice, speakEnglish } from '@/utils/speech'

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
/** 当前阶段文案：第一遍是记忆，后续是词形/词义/拼写；进度按单词而非内部步骤计数。 */
const stageTitle = computed(() => {
  // 第一遍尚未评分，复现次数由“忘记/认识/秒懂”决定，不能事先显示 1 / 1 误导为只学一遍。
  if (store.isMemoryStage) return '记忆 · 第 1 遍'
  const stage = store.currentStage as ReinforcementStage
  return `${stageLabel(stage)} · 第 ${store.stageNumber} / ${store.totalStages} 遍`
})
const skippedStageText = computed(() =>
  store.skippedStages.length > 0
    ? `本地题库不足，已跳过：${store.skippedStages.map((stage) => stageLabel(stage)).join('、')}`
    : '',
)

function requestedMode(): SessionMode {
  const raw = route.query.mode
  return typeof raw === 'string' && SESSION_MODES.includes(raw as SessionMode) ? (raw as SessionMode) : 'mixed'
}

function onExit(): void {
  // 会话保持未结束状态，下次进入会提示“继续上次学习”（PRD 5.3 恢复规则）。
  router.push('/')
}

/** 发音失败提示节流：一次会话内连续点击不重复弹消息。 */
let lastSpeechWarningAt = 0
function warnSpeechIfNeeded(): void {
  const status = getSpeechStatus()
  const now = Date.now()
  if (now - lastSpeechWarningAt < 8000) return
  if (!status.supported) {
    lastSpeechWarningAt = now
    ElMessage.warning('当前浏览器不支持语音合成，发音不可用。')
    return
  }
  if (shouldWarnMissingEnglishVoice()) {
    lastSpeechWarningAt = now
    ElMessage.warning('未检测到英文语音包，发音可能无声；请在系统或浏览器中添加英文语音。')
  }
}

async function onReplay(): Promise<void> {
  const entry = store.currentEntry
  if (!entry) return
  if (await playWordPronunciation(entry.lemma)) return
  warnSpeechIfNeeded()
  speakEnglish(entry.lemma)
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
  if (event.key === 'r' || event.key === 'R') {
    if (store.isMemoryStage) onReplay()
    return
  }
  if (store.phase !== 'active') return
  // 复现四选一：1–4 直接选题，避免每道题都要摸鼠标。
  if (store.canChooseStage && store.stageQuestion) {
    const index = Number(event.key) - 1
    if (Number.isInteger(index) && index >= 0 && index < store.stageQuestion.options.length) {
      event.preventDefault()
      store.submitChoice(index)
      return
    }
  }
  if (store.isMemoryStage && event.code === 'Space') {
    event.preventDefault()
    store.flip()
    return
  }
  if (store.isMemoryStage && store.flipped && !store.busy) {
    if (event.key === '1') store.grade(1)
    else if (event.key === '2') store.grade(2)
    else if (event.key === '3') store.grade(3)
  }
}

// 图片开关（PRD 4.6：用户可关闭图片节省流量），学习页挂载时读取一次。
const showImage = ref(true)
/** 自动播放发音（默认开，设置页可关）：新卡出现在正面时自动朗读词形。 */
const autoPlayAudio = ref(true)

// 自动播放：只在记忆卡正面朗读，复现阶段不播——否则词形题会直接把答案读出来。
watch(
  () => [store.currentEntry?.id, store.phase, store.isMemoryStage] as const,
  ([entryId, phase, memoryStage]) => {
    if (!autoPlayAudio.value || !entryId || phase !== 'active' || !memoryStage) return
    if (store.isReviewing || store.flipped) return
    const entry = store.currentEntry
    if (!entry) return
    void playWordPronunciation(entry.lemma).then((played) => {
      if (!played) speakEnglish(entry.lemma)
    })
  },
)

// 小结展示下一次复习时间（PRD 4.2）：到期未复习优先，其次最近一次未来到期。
const nextDue = ref<{ dueAt: number; count: number } | null>(null)
const overdueCount = ref(0)

watch(
  () => store.phase,
  async (phase) => {
    if (phase !== 'finished') return
    const now = Date.now()
    const bookId = store.session?.bookId
    const [upcoming, due] = await Promise.all([
      studyService.getUpcomingDueCards(now, bookId),
      studyService.getDueCounts(now, bookId),
    ])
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
  autoPlayAudio.value = await settingsService.getAutoPlayAudio()
  store.init(requestedMode())
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown)
})
</script>

<template>
  <!-- 加载中 -->
  <div v-if="store.phase === 'loading'" class="flex justify-center py-16">
    <el-skeleton :rows="3" animated class="w-full max-w-md" />
  </div>

  <!-- 中断恢复提示 -->
  <section v-else-if="store.phase === 'pending-resume'" class="space-y-4">
    <h1 class="type-h1">上次学习还没有结束</h1>
    <p class="text-sm text-muted">可以从中断的位置继续，或者重新开始一轮。</p>
    <div class="flex gap-2">
      <el-button type="primary" size="large" class="flex-1" @click="store.chooseResume(true)">
        继续上次学习
      </el-button>
      <el-button size="large" class="flex-1" @click="store.chooseResume(false)">重新开始</el-button>
    </div>
    <div>
      <RouterLink to="/" class="no-underline">
        <el-button link type="primary">返回首页</el-button>
      </RouterLink>
    </div>
  </section>

  <!-- 学习进行中 -->
  <div v-else-if="store.phase === 'active'" class="mx-auto max-w-3xl space-y-4">
    <header class="flex items-center gap-3 rounded-card border border-border bg-surface px-4 py-3 shadow-card">
      <span class="shrink-0 rounded-full bg-primary-soft px-3 py-1 text-xs font-semibold text-primary">{{ modeLabel }}</span>
      <span class="hidden shrink-0 text-xs font-medium text-muted sm:inline">{{ stageTitle }}</span>
      <el-progress
        class="flex-1"
        :percentage="store.progress.total === 0 ? 0 : Math.round((store.progress.done / store.progress.total) * 100)"
        :stroke-width="8"
        :show-text="false"
      />
      <span class="shrink-0 font-mono text-sm tabular-nums text-muted">{{ store.progress.done }} / {{ store.progress.total }}</span>
      <el-button link @click="onExit">退出</el-button>
    </header>

    <p v-if="skippedStageText" class="rounded-control bg-surface-muted px-3 py-2 text-xs text-muted">
      {{ skippedStageText }}
    </p>

    <!-- 某一遍答错：先纠正再继续；SRS 已按 Again 写入，不能假装这一遍通过。 -->
    <section
      v-if="store.stageFailure"
      class="space-y-4 rounded-panel border border-danger/40 bg-danger-soft p-6 text-center shadow-pop"
      role="alert"
    >
      <p class="text-xs font-semibold uppercase tracking-[0.2em] text-danger">
        {{ stageLabel(store.stageFailure.stage) }} · 本遍未通过
      </p>
      <p class="text-lg font-semibold text-text">{{ store.stageFailure.message }}</p>
      <p class="text-sm text-muted">
        正确答案：<strong class="text-text">{{ store.stageFailure.correctAnswer }}</strong>
      </p>
      <el-button type="primary" size="large" @click="store.continueAfterFailure">继续下一个单词</el-button>
    </section>

    <template v-else>
      <StudyCard
        v-if="store.isMemoryStage && store.currentEntry"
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

      <StudyChoiceStep
        v-else-if="store.stageQuestion"
        :question="store.stageQuestion"
        :disabled="store.busy"
        @choose="store.submitChoice"
      />

      <StudySpellingStep
        v-else-if="store.currentStage === 'spelling' && store.currentEntry"
        :entry="store.currentEntry"
        :disabled="store.busy"
        @submit="store.submitSpelling"
      />
    </template>

    <p v-if="store.errorMessage" class="text-sm text-danger">{{ store.errorMessage }}</p>
  </div>

  <!-- 空队列 -->
  <section v-else-if="store.phase === 'empty'" class="space-y-4 text-center py-16">
    <el-empty description="现在没有可学习的卡片。到期卡片都已处理完，新词会在到期的复习之后加入。" />
    <RouterLink to="/" class="no-underline">
      <el-button type="primary" size="large">返回首页</el-button>
    </RouterLink>
  </section>

  <!-- 一轮完成小结：落印确认（anim-seal-in 印章意象，reduced-motion 自动降级） -->
  <section v-else-if="store.phase === 'finished' && store.summary" class="anim-fade-up space-y-5">
    <div class="flex items-center justify-center gap-4 py-2">
      <el-result icon="success" title="本轮完成">
        <template #sub-title>
          <span class="text-sm text-muted">
            本轮共完成
            {{ store.summary.counts.again + store.summary.counts.good + store.summary.counts.easy }} 个单词
          </span>
        </template>
        <template #extra>
          <div class="grid w-full grid-cols-3 gap-3 text-center">
            <div class="rounded-card border border-danger/40 bg-danger-soft py-3">
              <p class="type-numeric text-2xl text-danger">{{ store.summary.counts.again }}</p>
              <p class="text-xs text-muted">忘记</p>
            </div>
            <div class="rounded-card border border-border bg-surface-muted py-3">
              <p class="type-numeric text-2xl text-text">{{ store.summary.counts.good }}</p>
              <p class="text-xs text-muted">认识</p>
            </div>
            <div class="rounded-card border border-primary/40 bg-primary-soft py-3">
              <p class="type-numeric text-2xl text-primary">{{ store.summary.counts.easy }}</p>
              <p class="text-xs text-muted">秒懂</p>
            </div>
          </div>
        </template>
      </el-result>
      <span class="seal anim-seal-in hidden shrink-0 text-sm md:inline-flex" aria-label="本轮学习完成印章">完成</span>
    </div>

    <section v-if="store.summary.againEntries.length > 0" class="space-y-2">
      <h2 class="text-sm font-semibold text-muted">忘记的词（会优先重试）</h2>
      <ul class="space-y-1">
        <li v-for="entry in store.summary.againEntries" :key="entry.id" class="flex gap-2 text-sm">
          <span class="font-semibold">{{ entry.lemma }}</span>
          <span class="text-muted">{{ entry.meaningZh }}</span>
        </li>
      </ul>
    </section>

    <section class="rounded-control bg-surface-muted px-4 py-3 text-sm">
      <p v-if="overdueCount > 0" class="text-text">
        还有 <strong>{{ overdueCount }}</strong> 张到期卡待复习，现在就可以开始。
      </p>
      <p v-else-if="nextDue" class="text-text">
        下一次复习：{{ formatMonthDay(nextDue.dueAt) }} {{ formatClock(nextDue.dueAt) }}
        <span class="text-muted">（共 {{ nextDue.count }} 张到期）</span>
      </p>
      <p v-else class="text-muted">暂无待复习卡片，今天可以休息了。</p>
    </section>

    <RouterLink to="/" class="block no-underline">
      <el-button type="primary" size="large" class="w-full">返回首页</el-button>
    </RouterLink>
  </section>
</template>
