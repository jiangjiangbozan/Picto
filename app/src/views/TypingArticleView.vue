<script setup lang="ts">
/**
 * @description 文章打字练习（覆盖式，无输入框）：直接对着原文打字，
 * 打对的字符变绿、打错的变红、当前位置高亮，支持空格与标点。
 * 隐藏输入框只负责捕获按键；首个按键开始计时，速度（WPM）与准确率实时更新。
 * 全部打对自动完成，也可中途「结束并保存」。
 */
import { ElAlert, ElButton, ElCard, ElProgress, ElResult, ElTag } from 'element-plus'
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import rawArticles from '@/packs/typing-articles.json'
import {
  computeRollingWpm,
  computeTypingStats,
  errorSuggestion,
  isCharMatch,
  round1,
  topErrorChars,
} from '@/core/typing'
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

interface RenderChar {
  ch: string
  state: 'correct' | 'wrong' | 'current' | 'rest'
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
const hiddenInput = ref<HTMLInputElement | null>(null)
/** 每次敲击的时间戳（含错误字符），用于滚动窗口实时速度。 */
const keystrokeTimes = ref<number[]>([])
/** 本轮打错字符分布（字符 → 次数），用于常错字符统计。 */
const errorCounts = ref<Record<string, number>>({})
let ticker: ReturnType<typeof setInterval> | undefined
let lastInputValue = ''

/** 逐字符渲染：已打位置用「打出的字符」覆盖原文，按对错着色；当前位置高亮。 */
const renderChars = computed<RenderChar[]>(() => {
  const text = article.value?.text ?? ''
  const typed = input.value
  return [...text].map((ch, index) => {
    if (index < typed.length) {
      const typedChar = typed[index] ?? ch
      return { ch: typedChar, state: isCharMatch(typedChar, ch, false) ? 'correct' : 'wrong' }
    }
    if (index === typed.length) return { ch, state: 'current' }
    return { ch, state: 'rest' }
  })
})

const progress = computed(() => {
  const text = article.value?.text ?? ''
  return text.length > 0 ? Math.round((input.value.length / text.length) * 100) : 0
})

const liveStats = computed(() => {
  const base = computeTypingStats(correctChars.value, totalChars.value, elapsedMs())
  return { ...base, wpm: computeRollingWpm(keystrokeTimes.value, now.value) }
})

/** 本轮常错字符 Top3 与建议（结束时展示）。 */
const sessionTopErrors = computed(() => topErrorChars(errorCounts.value, 3))
const sessionSuggestion = computed(() => {
  const worst = sessionTopErrors.value[0]
  return worst ? errorSuggestion(worst.char) : ''
})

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

function focusInput(): void {
  // preventScroll：隐藏输入框聚焦不应引起页面滚动（否则会滚到输入框所在位置，看不到文章开头）。
  nextTick(() => hiddenInput.value?.focus({ preventScroll: true }))
}

function onInput(): void {
  const text = article.value?.text ?? ''
  // 超出原文长度的输入截断，多出的字符按错误计。
  if (input.value.length > text.length) {
    const overflow = input.value.length - text.length
    for (let count = 0; count < overflow; count += 1) {
      errors.value += 1
      totalChars.value += 1
      keystrokeTimes.value.push(Date.now())
    }
    input.value = input.value.slice(0, text.length)
    lastInputValue = input.value
  }
  startTimerIfNeeded()
  const delta = input.value.length - lastInputValue.length
  if (delta > 0) {
    totalChars.value += delta
    for (let index = lastInputValue.length; index < input.value.length; index += 1) {
      const typedChar = input.value[index] ?? ''
      const targetChar = text[index] ?? ''
      keystrokeTimes.value.push(Date.now())
      if (isCharMatch(typedChar, targetChar, false)) {
        correctChars.value += 1
      } else {
        errors.value += 1
        errorCounts.value[typedChar] = (errorCounts.value[typedChar] ?? 0) + 1
      }
    }
  }
  lastInputValue = input.value
  if (article.value && input.value === text) {
    void finishSession()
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
      errorCounts: { ...errorCounts.value },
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
  keystrokeTimes.value = []
  errorCounts.value = {}
  stopTicker()
  focusInput()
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
      <RouterLink to="/typing" class="no-underline">
        <el-button link type="primary">返回打字练习</el-button>
      </RouterLink>
    </div>

    <template v-if="!article">
      <p class="text-sm text-muted">选择一篇文章开始（文章为原创雅思风格练习短文，非真题）。</p>
      <ul class="space-y-3">
        <li v-for="item in articles" :key="item.id">
          <button type="button" class="w-full cursor-pointer border-0 bg-transparent p-0 text-left" @click="pickArticle(item)">
            <el-card shadow="hover" class="w-full">
              <h2 class="mb-1 text-base font-semibold">{{ item.title }}</h2>
              <p class="text-sm text-muted">{{ item.description }} · {{ item.text.length }} 字符</p>
            </el-card>
          </button>
        </li>
      </ul>
    </template>

    <template v-else-if="finished">
      <section class="rounded-2xl border border-border bg-surface p-6 text-sm">
        <el-result icon="success" :title="`${article.title} · 完成`">
          <template #sub-title>
            <p class="text-muted">
              速度 <strong class="text-2xl text-text">{{ lastWpm }}</strong> WPM ·
              准确率 <strong class="text-2xl text-text">{{ Math.round(lastAccuracy * 100) }}%</strong>
            </p>
          </template>
          <template #extra>
            <div class="mx-auto max-w-sm text-left">
              <p class="mb-1 text-muted">错误 {{ errors }} 次</p>
              <p v-if="sessionTopErrors.length > 0" class="mb-2 text-muted">
                常错字符：
                <el-tag v-for="item in sessionTopErrors" :key="item.char" size="small" effect="plain" class="mr-1">
                  {{ item.char === ' ' ? '空格' : item.char }} ×{{ item.count }}
                </el-tag>
              </p>
              <el-alert
                v-if="sessionSuggestion"
                type="warning"
                :closable="false"
                show-icon
                :title="sessionSuggestion"
                class="mb-3"
              />
              <p class="mb-4">
                <el-tag v-if="lastWpm >= goal" type="success">已达目标 {{ goal }} WPM</el-tag>
                <el-tag v-else type="info">目标 {{ goal }} WPM，还差 {{ round1(Math.max(0, goal - lastWpm)) }}</el-tag>
              </p>
              <div class="flex justify-center gap-2">
                <el-button @click="article = null">选择其他文章</el-button>
                <el-button type="primary" @click="pickArticle(article)">重打一遍</el-button>
              </div>
              <p v-if="errorMessage" class="mt-2 text-danger">{{ errorMessage }}</p>
            </div>
          </template>
        </el-result>
      </section>
    </template>

    <template v-else>
      <div class="flex items-center justify-between gap-3 text-sm text-muted">
        <span>进度 {{ progress }}%</span>
        <span class="flex-1">
          <el-progress :percentage="progress" :stroke-width="8" :show-text="false" />
        </span>
        <span>
          速度 <strong class="text-text">{{ liveStats.wpm }}</strong> WPM ·
          准确率 <strong class="text-text">{{ Math.round(liveStats.accuracy * 100) }}%</strong>
          <span class="ml-2">（目标 {{ goal }} WPM）</span>
        </span>
      </div>

      <section
        class="typing-surface relative cursor-text rounded-2xl border border-border bg-surface p-6"
        @click="focusInput"
      >
        <!-- 隐藏输入框只用于捕获按键；fixed 定位在视口中央，聚焦时浏览器无需滚动即可显示，
             页面位置不会随输入框位置跳动（无论文章滚动到哪一段）。 -->
        <input
          ref="hiddenInput"
          v-model="input"
          type="text"
          class="fixed left-1/2 top-1/2 h-px w-px opacity-0"
          autocomplete="off"
          autocapitalize="off"
          autocorrect="off"
          spellcheck="false"
          aria-label="打字输入（隐藏）"
          @input="onInput"
        />
        <h2 class="mb-3 text-base font-semibold">{{ article.title }}</h2>
        <p class="select-none whitespace-pre-wrap font-mono text-2xl leading-relaxed tracking-wide">
          <span
            v-for="(item, index) in renderChars"
            :key="index"
            :class="{
              'text-success': item.state === 'correct',
              'text-danger bg-danger/10 rounded-sm': item.state === 'wrong',
              'text-text border-b-2 border-primary': item.state === 'current',
              'text-muted': item.state === 'rest',
            }"
          >{{ item.ch }}</span>
        </p>
        <div class="mt-4 flex items-center justify-between text-xs text-muted">
          <p>点击任意位置开始打字；输入与原文不一致的字符会变红并降低准确率。</p>
          <el-button size="small" @click="finishSession">结束并保存</el-button>
        </div>
      </section>
    </template>
  </div>
</template>
