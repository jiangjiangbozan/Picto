<script setup lang="ts">
/**
 * @description 单词打字练习：按中文释义打出英文单词，每轮 10 词。
 * 首个按键开始计时，输入时实时更新速度（WPM）与准确率，回车确认。
 * 确认正确进入下一词；打错按错键计入错误，回车确认错误也计入。
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import type { Entry } from '@/models/word-pack'
import { computeTypingStats, countMatchedPrefix, isWordCorrect } from '@/core/typing'
import { getPack } from '@/packs/environment-60'
import { settingsService } from '@/services/settingsService'
import { typingService } from '@/services/typingService'

const ROUND_SIZE = 10

const pack = getPack()

const round = ref<Entry[]>([])
const currentIndex = ref(0)
const input = ref('')
const startedAt = ref(0)
const now = ref(0)
const correctChars = ref(0)
const totalChars = ref(0)
const errors = ref(0)
const wrongWordCount = ref(0)
const finished = ref(false)
const lastWpm = ref(0)
const lastAccuracy = ref(0)
const goal = ref(0)
const errorMessage = ref('')
let ticker: ReturnType<typeof setInterval> | undefined
/** 上一次输入框内容，用于计算本次敲击的增量（支持删除重打）。 */
let lastInputValue = ''

const current = computed<Entry | undefined>(() => round.value[currentIndex.value])
const progress = computed(() => `${currentIndex.value + 1} / ${round.value.length}`)

const liveStats = computed(() => computeTypingStats(correctChars.value, totalChars.value, elapsedMs()))

function elapsedMs(): number {
  return startedAt.value > 0 ? now.value - startedAt.value : 0
}

function sampleRound(): Entry[] {
  const pool = [...pack.entries]
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1))
    const left = pool[i]!
    const right = pool[j]!
    pool[i] = right
    pool[j] = left
  }
  return pool.slice(0, ROUND_SIZE)
}

function startTimerIfNeeded(): void {
  if (startedAt.value === 0) {
    startedAt.value = Date.now()
    now.value = startedAt.value
    ticker = setInterval(() => {
      now.value = Date.now()
    }, 500)
  }
}

function stopTicker(): void {
  if (ticker) clearInterval(ticker)
  ticker = undefined
}

function onInput(): void {
  const target = current.value?.lemma ?? ''
  const matchedBefore = countMatchedPrefix(lastInputValue, target)
  const matchedAfter = countMatchedPrefix(input.value, target)
  startTimerIfNeeded()
  const delta = input.value.length - lastInputValue.length
  if (delta > 0) {
    // 本次新增敲击字符数：每个新字符都计入敲击总数，其中与目标一致的部分计入正确数。
    totalChars.value += delta
    const gained = Math.max(0, matchedAfter - matchedBefore)
    correctChars.value += gained
    errors.value += delta - gained
  }
  lastInputValue = input.value
}

function onKeydown(event: KeyboardEvent): void {
  if (event.key !== 'Enter') return
  const target = current.value?.lemma ?? ''
  startTimerIfNeeded()
  if (isWordCorrect(input.value, target)) {
    if (currentIndex.value + 1 >= round.value.length) {
      finishRound()
    } else {
      currentIndex.value += 1
      input.value = ''
      lastInputValue = ''
    }
  } else {
    errors.value += 1
    wrongWordCount.value += 1
  }
}

async function finishRound(): Promise<void> {
  stopTicker()
  now.value = Date.now()
  const stats = computeTypingStats(correctChars.value, totalChars.value, elapsedMs())
  lastWpm.value = stats.wpm
  lastAccuracy.value = stats.accuracy
  finished.value = true
  try {
    await typingService.submitLog({
      mode: 'word',
      sourceId: String(round.value.length),
      wpm: stats.wpm,
      accuracy: stats.accuracy,
      goalWpm: goal.value,
      durationMs: elapsedMs(),
      totalChars: totalChars.value,
      errors: errors.value,
    })
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : String(error)
  }
}

function restart(): void {
  round.value = sampleRound()
  currentIndex.value = 0
  input.value = ''
  startedAt.value = 0
  now.value = 0
  correctChars.value = 0
  totalChars.value = 0
  errors.value = 0
  wrongWordCount.value = 0
  finished.value = false
  lastWpm.value = 0
  lastAccuracy.value = 0
  errorMessage.value = ''
  lastInputValue = ''
  stopTicker()
}

onMounted(async () => {
  goal.value = await settingsService.getTypingGoalWpm()
  round.value = sampleRound()
})

onBeforeUnmount(stopTicker)
</script>

<template>
  <div class="flex flex-col gap-6">
    <div class="flex items-center justify-between">
      <h1 class="text-xl font-bold">单词打字</h1>
      <RouterLink to="/typing" class="text-sm text-muted underline-offset-4 hover:underline">返回打字练习</RouterLink>
    </div>

    <template v-if="finished">
      <section class="rounded-2xl border border-border bg-surface p-6 text-center text-sm">
        <h2 class="mb-2 text-lg font-bold">本轮完成</h2>
        <p class="mb-1 text-text">
          速度 <strong class="text-2xl">{{ lastWpm }}</strong> WPM ·
          准确率 <strong class="text-2xl">{{ Math.round(lastAccuracy * 100) }}%</strong>
        </p>
        <p class="mb-1 text-muted">错误 {{ errors }} 次（含拼错词 {{ wrongWordCount }} 个）</p>
        <p class="mb-4">
          <span v-if="lastWpm >= goal" class="text-success">已达目标 {{ goal }} WPM</span>
          <span v-else class="text-muted">目标 {{ goal }} WPM，还差 {{ Math.max(0, goal - lastWpm) }}</span>
        </p>
        <div class="flex justify-center gap-2">
          <button
            type="button"
            class="rounded-lg border border-border bg-surface-muted px-4 py-2 text-sm text-text transition-colors duration-200 hover:border-primary"
            @click="restart"
          >
            再来一轮
          </button>
          <RouterLink to="/typing" class="rounded-lg border border-border bg-surface-muted px-4 py-2 text-sm text-text no-underline transition-colors duration-200 hover:border-primary">
            返回入口
          </RouterLink>
        </div>
        <p v-if="errorMessage" class="mt-2 text-danger">{{ errorMessage }}</p>
      </section>
    </template>

    <template v-else>
      <div class="flex items-center justify-between text-sm text-muted">
        <span>第 {{ progress }} 词</span>
        <span>
          速度 {{ liveStats.wpm }} WPM · 准确率 {{ Math.round(liveStats.accuracy * 100) }}%（目标 {{ goal }} WPM）
        </span>
      </div>

      <section v-if="current" class="rounded-2xl border border-border bg-surface p-6">
        <p class="mb-1 text-center text-2xl font-bold text-text">{{ current.meaningZh }}</p>
        <p class="mb-4 text-center text-sm text-muted">{{ current.pos }} · 打出对应的英文单词</p>
        <input
          v-model="input"
          type="text"
          class="w-full rounded-xl border border-border bg-surface-muted px-4 py-3 text-center text-xl text-text"
          autocomplete="off"
          autocapitalize="off"
          autocorrect="off"
          spellcheck="false"
          :aria-label="current.meaningZh"
          @input="onInput"
          @keydown="onKeydown"
        />
        <p class="mt-3 text-center text-xs text-muted">按 Enter 确认</p>
      </section>
    </template>
  </div>
</template>
