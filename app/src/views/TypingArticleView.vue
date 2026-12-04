<script setup lang="ts">
/**
 * @description 文章打字练习：打雅思风格原创短文，实时显示速度与准确率。
 * 首个按键开始计时；全部打对自动完成，也可中途「结束并保存」提前收尾。
 * 正确前缀高亮为绿色，当前待打字符高亮为黄色。
 */
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import rawArticles from '@/packs/typing-articles.json'
import { computeTypingStats, countMatchedPrefix } from '@/core/typing'
import { settingsService } from '@/services/settingsService'
import { typingService } from '@/services/typingService'

interface TypingArticle {
  id: string
  title: string
  source: string
  qualityStatus: string
  description: string
  text: string
}

const articles = ref<TypingArticle[]>((rawArticles as { articles: TypingArticle[] }).articles)
const article = ref<TypingArticle | null>(null)
const input = ref('')
const startedAt = ref(0)
const now = ref(0)
const correctChars = ref(0)
const totalChars = ref(0)
const errors = ref(0)
const finished = ref(false)
const lastWpm = ref(0)
const lastAccuracy = ref(0)
const goal = ref(0)
const errorMessage = ref('')
let ticker: ReturnType<typeof setInterval> | undefined
let lastInputValue = ''

const matchedCount = computed(() => countMatchedPrefix(input.value, article.value?.text ?? ''))

/** 展示文本三段：已正确输入（绿）、当前待打字符（黄）、剩余（灰）。 */
const displayParts = computed(() => {
  const text = article.value?.text ?? ''
  const matched = matchedCount.value
  return {
    done: text.slice(0, matched),
    currentChar: text.slice(matched, matched + 1),
    rest: text.slice(matched + 1),
  }
})

const progress = computed(() => {
  const text = article.value?.text ?? ''
  return text.length > 0 ? Math.round((matchedCount.value / text.length) * 100) : 0
})

const liveStats = computed(() => computeTypingStats(correctChars.value, totalChars.value, elapsedMs()))

function elapsedMs(): number {
  return startedAt.value > 0 ? now.value - startedAt.value : 0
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
  const target = article.value?.text ?? ''
  const matchedBefore = countMatchedPrefix(lastInputValue, target)
  const matchedAfter = countMatchedPrefix(input.value, target)
  startTimerIfNeeded()
  const delta = input.value.length - lastInputValue.length
  if (delta > 0) {
    totalChars.value += delta
    const gained = Math.max(0, matchedAfter - matchedBefore)
    correctChars.value += gained
    errors.value += delta - gained
  }
  lastInputValue = input.value
  if (article.value && input.value === article.value.text) {
    finishSession()
  }
}

async function finishSession(): Promise<void> {
  if (finished.value) return
  stopTicker()
  now.value = Date.now()
  const stats = computeTypingStats(correctChars.value, totalChars.value, elapsedMs())
  lastWpm.value = stats.wpm
  lastAccuracy.value = stats.accuracy
  finished.value = true
  try {
    await typingService.submitLog({
      mode: 'article',
      sourceId: article.value?.id ?? '',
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

function pickArticle(selected: TypingArticle): void {
  article.value = selected
  input.value = ''
  lastInputValue = ''
  startedAt.value = 0
  now.value = 0
  correctChars.value = 0
  totalChars.value = 0
  errors.value = 0
  finished.value = false
  lastWpm.value = 0
  lastAccuracy.value = 0
  errorMessage.value = ''
  stopTicker()
}

onMounted(async () => {
  goal.value = await settingsService.getTypingGoalWpm()
})

onBeforeUnmount(stopTicker)
</script>

<template>
  <div class="flex flex-col gap-6">
    <div class="flex items-center justify-between">
      <h1 class="text-xl font-bold">文章打字</h1>
      <RouterLink to="/typing" class="text-sm text-muted underline-offset-4 hover:underline">返回打字练习</RouterLink>
    </div>

    <template v-if="!article">
      <p class="text-sm text-muted">选择一篇文章开始（文章为原创雅思风格练习短文，非真题）。</p>
      <ul class="space-y-3">
        <li v-for="item in articles" :key="item.id">
          <button
            type="button"
            class="w-full rounded-2xl border border-border bg-surface p-5 text-left transition-colors duration-200 hover:border-primary"
            @click="pickArticle(item)"
          >
            <h2 class="mb-1 text-base font-semibold text-text">{{ item.title }}</h2>
            <p class="text-sm text-muted">{{ item.description }} · {{ item.text.length }} 字符</p>
          </button>
        </li>
      </ul>
    </template>

    <template v-else-if="finished">
      <section class="rounded-2xl border border-border bg-surface p-6 text-center text-sm">
        <h2 class="mb-2 text-lg font-bold">{{ article.title }} · 完成</h2>
        <p class="mb-1 text-text">
          速度 <strong class="text-2xl">{{ lastWpm }}</strong> WPM ·
          准确率 <strong class="text-2xl">{{ Math.round(lastAccuracy * 100) }}%</strong>
        </p>
        <p class="mb-4">
          <span v-if="lastWpm >= goal" class="text-success">已达目标 {{ goal }} WPM</span>
          <span v-else class="text-muted">目标 {{ goal }} WPM，还差 {{ Math.max(0, goal - lastWpm) }}</span>
        </p>
        <div class="flex justify-center gap-2">
          <button
            type="button"
            class="rounded-lg border border-border bg-surface-muted px-4 py-2 text-sm text-text transition-colors duration-200 hover:border-primary"
            @click="article = null"
          >
            选择其他文章
          </button>
          <button
            type="button"
            class="rounded-lg border border-border bg-surface-muted px-4 py-2 text-sm text-text transition-colors duration-200 hover:border-primary"
            @click="pickArticle(article)"
          >
            重打一遍
          </button>
        </div>
        <p v-if="errorMessage" class="mt-2 text-danger">{{ errorMessage }}</p>
      </section>
    </template>

    <template v-else>
      <div class="flex items-center justify-between text-sm text-muted">
        <span>进度 {{ progress }}%</span>
        <span>
          速度 {{ liveStats.wpm }} WPM · 准确率 {{ Math.round(liveStats.accuracy * 100) }}%（目标 {{ goal }} WPM）
        </span>
      </div>

      <section class="rounded-2xl border border-border bg-surface p-6">
        <h2 class="mb-3 text-base font-semibold">{{ article.title }}</h2>
        <p class="mb-4 whitespace-pre-wrap font-mono text-base leading-relaxed">
          <span class="text-success">{{ displayParts.done }}</span><span class="bg-warn/30 text-text">{{ displayParts.currentChar }}</span><span class="text-muted">{{ displayParts.rest }}</span>
        </p>
        <textarea
          v-model="input"
          rows="4"
          class="w-full rounded-xl border border-border bg-surface-muted px-4 py-3 font-mono text-base text-text"
          autocomplete="off"
          autocapitalize="off"
          autocorrect="off"
          spellcheck="false"
          aria-label="打字输入区"
          @input="onInput"
        />
        <div class="mt-3 flex items-center justify-between">
          <p class="text-xs text-muted">打完全文自动完成；输入与原文不一致的字符会降低准确率。</p>
          <button
            type="button"
            class="rounded-lg border border-border bg-surface-muted px-4 py-2 text-sm text-text transition-colors duration-200 hover:border-primary"
            @click="finishSession"
          >
            结束并保存
          </button>
        </div>
      </section>
    </template>
  </div>
</template>
