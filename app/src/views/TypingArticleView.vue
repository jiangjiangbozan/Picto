<script setup lang="ts">
/**
 * @description 文章打字练习（覆盖式，无输入框）：直接对着原文打字，
 * 打对的字符变绿、打错的变红、当前位置高亮，支持空格与标点。
 * 隐藏输入框只负责捕获按键；首个按键开始计时，速度（WPM）与准确率实时更新。
 * 全部打对自动完成，也可中途「结束并保存」；到达时长上限自动结算。
 * 竞速模式（默认开）：上下两条泳道显示双方进度，对手按动态配速实时逼近；
 * 配速员每 7 秒说一句场上事实与下一步动作，泳道下方同步显示对手正在打的原文片段。
 */
import { ElAlert, ElButton, ElProgress, ElResult, ElTag } from 'element-plus'
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import rawArticles from '@/packs/typing-articles.json'
import {
  advanceRival,
  computeRacerProgress,
  computeRollingWpm,
  computeTypingStats,
  countFilled,
  createTypingBuffer,
  deleteAt,
  errorSuggestion,
  estimateCatchUpSeconds,
  insertCharAt,
  isBufferCorrect,
  isCharMatch,
  moveCursor,
  racerCoach,
  round1,
  topErrorChars,
  type RacerState,
} from '@/core/typing'
import type { RivalMotion, TypingBuffer } from '@/core/typing'
import { settingsService } from '@/services/settingsService'
import { typingService } from '@/services/typingService'
import TypingRaceLane from '@/components/typing/TypingRaceLane.vue'
import UiPanel from '@/components/ui/UiPanel.vue'
import UiStatusPill from '@/components/ui/UiStatusPill.vue'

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
/** 逐字符缓冲区与光标位置：方向键只移动光标，打字覆盖光标处字符。 */
const buffer = ref<TypingBuffer>(createTypingBuffer(0))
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
// 竞速与时长设置。
const racerEnabled = ref(true)
const durationMinutes = ref(30)
const timeoutReached = ref(false)
/** 对手连续进度：每 tick 按橡皮筋配速推进，不用「经过时间 × 固定 WPM」重新推算。 */
const rivalMotion = ref<RivalMotion>({ chars: 0, wpm: 0, trend: 'steady' })
/** 最近一次敲击时间：用于识别长时间停手（配速员据此换一句提醒）。 */
const lastKeystrokeAt = ref(0)
let lastRivalTickAt = 0
let ticker: ReturnType<typeof setInterval> | undefined

/** 竞争者基础配速 = 玩家目标 +10 WPM，实际配速会随差距与玩家实时速度浮动。 */
const rivalBaseWpm = computed(() => Math.round(goal.value + 10))

const targetChars = computed<string[]>(() => [...(article.value?.text ?? '')])
const cursorAtEnd = computed(() => buffer.value.cursor >= targetChars.value.length)

/** 逐字符渲染：缓冲区字符覆盖原文并按对错着色，光标处叠加可见竖线。 */
const renderChars = computed<RenderChar[]>(() => {
  const typed = buffer.value.typed
  return targetChars.value.map((ch, index) => {
    const typedChar = typed[index]
    if (typedChar !== null && typedChar !== undefined) {
      return { ch: typedChar, state: isCharMatch(typedChar, ch, false) ? 'correct' : 'wrong' }
    }
    if (index === buffer.value.cursor) return { ch, state: 'current' }
    return { ch, state: 'rest' }
  })
})

const progress = computed(() => {
  const length = targetChars.value.length
  return length > 0 ? Math.round((countFilled(buffer.value) / length) * 100) : 0
})

const liveStats = computed(() => {
  const base = computeTypingStats(correctChars.value, totalChars.value, elapsedMs())
  return { ...base, wpm: computeRollingWpm(keystrokeTimes.value, now.value) }
})

/** 竞速状态：玩家按填充进度推进，对手按动态配速连续追赶。 */
const racer = computed<RacerState>(() =>
  computeRacerProgress(countFilled(buffer.value), targetChars.value.length, rivalMotion.value),
)

/** 对手还要多久追上；null 表示按当前配速追不上（或对手已在前面）。 */
const catchUpSeconds = computed(() =>
  estimateCatchUpSeconds(countFilled(buffer.value), rivalMotion.value.chars, liveStats.value.wpm, rivalMotion.value.wpm),
)

/** 台词换句种子：每 7 秒换一句，状态变化时立即换池，避免每 tick 变脸。 */
const coachSeed = computed(() => Math.floor(Math.max(0, now.value - startedAt.value) / 1000 / 7))
const idleSeconds = computed(() =>
  startedAt.value > 0 && lastKeystrokeAt.value > 0 ? Math.max(0, (now.value - lastKeystrokeAt.value) / 1000) : 0,
)
const coach = computed(() =>
  racerCoach(racer.value, {
    started: startedAt.value > 0,
    finished: finished.value,
    won: racer.value.status === 'won',
    idleSec: idleSeconds.value,
    seed: coachSeed.value,
  }),
)

/** 对手输入窗口：只看当前位置前后各十几个字符，保证单行可读。 */
const RIVAL_WINDOW_BEFORE = 14
const RIVAL_WINDOW_AFTER = 18
const rivalSample = computed(() => {
  const text = article.value?.text ?? ''
  const at = Math.min(Math.max(0, Math.floor(rivalMotion.value.chars)), text.length)
  return {
    before: text.slice(Math.max(0, at - RIVAL_WINDOW_BEFORE), at),
    current: text.slice(at, at + 1),
    after: text.slice(at + 1, at + 1 + RIVAL_WINDOW_AFTER),
    atEnd: at >= text.length,
  }
})

/** 剩余时间（分钟上限倒计时）；未开始时显示完整时长。 */
const remainingMs = computed(() => {
  const limit = durationMinutes.value * 60000
  if (startedAt.value === 0) return limit
  return Math.max(0, limit - (now.value - startedAt.value))
})
const remainingText = computed(() => {
  const total = Math.ceil(remainingMs.value / 1000)
  const minutes = Math.floor(total / 60)
  const seconds = total % 60
  return `${minutes}:${String(seconds).padStart(2, '0')}`
})
const timeLow = computed(() => remainingMs.value <= 5 * 60000 && remainingMs.value > 0)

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
    lastRivalTickAt = startedAt.value
    ticker = setInterval(() => {
      now.value = Date.now()
      advanceRivalOnTick()
      // 到达时长上限自动结算（防短文提前打完导致时间设置失效）。
      if (remainingMs.value <= 0 && !finished.value) {
        timeoutReached.value = true
        void finishSession()
      }
    }, 300)
  }
}

/** 对手推进：使用上一 tick 的差距决定追赶力度，避免同帧内循环依赖。 */
function advanceRivalOnTick(): void {
  if (!racerEnabled.value || finished.value || !article.value || startedAt.value === 0) return
  const deltaMs = now.value - lastRivalTickAt
  lastRivalTickAt = now.value
  if (deltaMs <= 0) return
  rivalMotion.value = advanceRival(
    rivalMotion.value.chars,
    targetChars.value.length,
    deltaMs,
    rivalBaseWpm.value,
    liveStats.value.wpm,
    racer.value.gapPercent,
  )
}

function stopTicker(): void {
  if (ticker) clearInterval(ticker)
  ticker = undefined
}

function focusInput(): void {
  // preventScroll：隐藏输入框聚焦不应引起页面滚动（否则会滚到输入框所在位置，看不到文章开头）。
  nextTick(() => hiddenInput.value?.focus({ preventScroll: true }))
}

/** 隐藏输入框只负责捕获按键；粘贴/中文输入法的成段文字在这里逐字符处理。 */
function onNativeInput(event: Event): void {
  const element = event.target as HTMLInputElement
  const text = element.value
  element.value = ''
  for (const ch of text) handleTypedChar(ch)
}

function handleTypedChar(ch: string): void {
  startTimerIfNeeded()
  const target = targetChars.value
  const state = buffer.value
  const at = Date.now()
  totalChars.value += 1
  keystrokeTimes.value.push(at)
  lastKeystrokeAt.value = at
  const targetChar = target[state.cursor]
  if (targetChar === undefined) {
    // 光标已在末尾：超出的字符按错误计，不写入缓冲区。
    errors.value += 1
    errorCounts.value[ch] = (errorCounts.value[ch] ?? 0) + 1
    return
  }
  if (isCharMatch(ch, targetChar, false)) {
    correctChars.value += 1
  } else {
    errors.value += 1
    errorCounts.value[ch] = (errorCounts.value[ch] ?? 0) + 1
  }
  buffer.value = insertCharAt(state, ch)
  // 覆盖修正后全文与原文一致 → 自动完成。
  if (article.value && isBufferCorrect(buffer.value, target.join(''), false)) void finishSession()
}

function onKeydown(event: KeyboardEvent): void {
  if (event.isComposing) return
  const state = buffer.value
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    event.preventDefault()
    buffer.value = { ...state, cursor: moveCursor(state, event.key === 'ArrowLeft' ? -1 : 1) }
    return
  }
  if (event.key === 'Home' || event.key === 'End') {
    event.preventDefault()
    buffer.value = { ...state, cursor: event.key === 'Home' ? 0 : state.typed.length }
    return
  }
  if (event.key === 'Backspace' || event.key === 'Delete') {
    event.preventDefault()
    buffer.value = deleteAt(state, event.key === 'Backspace')
    return
  }
  if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
    event.preventDefault()
    handleTypedChar(event.key)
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
  buffer.value = createTypingBuffer(targetChars.value.length)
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
  timeoutReached.value = false
  rivalMotion.value = { chars: 0, wpm: 0, trend: 'steady' }
  lastRivalTickAt = 0
  lastKeystrokeAt.value = 0
  stopTicker()
  focusInput()
}

onMounted(async () => {
  goal.value = await settingsService.getTypingGoalWpm()
  racerEnabled.value = await settingsService.getTypingRacerEnabled()
  durationMinutes.value = await settingsService.getTypingDurationMinutes()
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
            <UiPanel hoverable class="w-full">
              <h2 class="mb-1 text-base font-semibold">{{ item.title }}</h2>
              <p class="text-sm text-muted">{{ item.description }} · {{ item.text.length }} 字符</p>
            </UiPanel>
          </button>
        </li>
      </ul>
    </template>

    <template v-else-if="finished">
      <UiPanel class="anim-pop-in text-sm">
        <el-result
          icon="success"
          :title="`${article.title} · ${timeoutReached ? '时间到' : '完成'}`"
        >
          <template #sub-title>
            <UiStatusPill
              v-if="racerEnabled"
              class="mx-auto mb-2 w-fit"
              :label="racer.status === 'won' ? '竞速胜出' : '竞速结束'"
              :tone="racer.status === 'won' ? 'success' : 'warn'"
            />
            <p class="text-muted">
              速度 <strong class="text-2xl text-text">{{ lastWpm }}</strong> WPM ·
              准确率 <strong class="text-2xl text-text">{{ Math.round(lastAccuracy * 100) }}%</strong>
              <template v-if="racerEnabled && article">
                · 竞速结果
                <strong :class="racer.playerAhead ? 'text-primary' : 'text-warn'">
                  {{ racer.playerAhead ? `领先 ${racer.gapPercent}%` : `落后 ${Math.abs(racer.gapPercent)}%` }}
                </strong>
              </template>
            </p>
            <p v-if="timeoutReached" class="mt-1 text-xs text-muted">
              已到达 {{ durationMinutes }} 分钟时长上限，本轮自动结算；进度 {{ progress }}%。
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
      </UiPanel>
    </template>

    <template v-else>
      <!-- 竞速追赶：双泳道进度条 + 配速员台词 + 对手输入窗口（无卡通角色与透视特效） -->
      <TypingRaceLane
        v-if="racerEnabled"
        :player-progress="racer.playerProgress"
        :rival-progress="racer.rivalProgress"
        :player-wpm="liveStats.wpm"
        :rival-wpm="rivalMotion.wpm"
        :gap-percent="racer.gapPercent"
        :status="racer.status"
        :trend="racer.trend"
        :coach-text="coach.text"
        :coach-tone="coach.tone"
        :eta-seconds="catchUpSeconds"
        :sample="rivalSample"
        :player-finished="racer.playerProgress >= 1"
        :rival-finished="racer.rivalProgress >= 1"
      />

      <div class="flex items-center justify-between gap-3 text-sm text-muted">
        <span>
          剩余时间
          <strong class="font-mono tabular-nums" :class="timeLow ? 'text-danger' : 'text-text'">{{ remainingText }}</strong>
          <span class="ml-1">/ 上限 {{ durationMinutes }} 分钟</span>
        </span>
        <span class="flex-1">
          <el-progress :percentage="progress" :stroke-width="8" :show-text="false" />
        </span>
        <span>
          速度 <strong class="text-text">{{ liveStats.wpm }}</strong> WPM ·
          准确率 <strong class="text-text">{{ Math.round(liveStats.accuracy * 100) }}%</strong>
          <span class="ml-2">（目标 {{ goal }} WPM）</span>
        </span>
      </div>

      <UiPanel class="typing-surface relative cursor-text p-6" @click="focusInput">
        <!-- 隐藏输入框只用于捕获按键；fixed 定位在视口中央，聚焦时浏览器无需滚动即可显示，
             页面位置不会随输入框位置跳动（无论文章滚动到哪一段）。 -->
        <input
          ref="hiddenInput"
          type="text"
          class="fixed left-1/2 top-1/2 h-px w-px opacity-0"
          autocomplete="off"
          autocapitalize="off"
          autocorrect="off"
          spellcheck="false"
          aria-label="打字输入（隐藏）"
          @input="onNativeInput"
          @keydown="onKeydown"
        />
        <h2 class="mb-3 text-base font-semibold">{{ article.title }}</h2>
        <p class="select-none whitespace-pre-wrap font-ielts text-2xl leading-relaxed tracking-wide">
          <span
            v-for="(item, index) in renderChars"
            :key="index"
            class="relative"
            :class="{
              'text-success': item.state === 'correct',
              'text-danger bg-danger/10 rounded-sm': item.state === 'wrong',
              'text-text border-b-2 border-primary': item.state === 'current',
              'text-muted': item.state === 'rest',
            }"
          ><span
              v-if="index === buffer.cursor"
              class="absolute inset-y-0 -left-0.5 w-0.5 animate-pulse rounded-sm bg-primary"
              aria-hidden="true"
            />{{ item.ch }}</span><span v-if="cursorAtEnd" class="relative inline-block w-0"><span
              class="absolute inset-y-0 left-0 w-0.5 animate-pulse rounded-sm bg-primary"
              aria-hidden="true"
            /></span>
        </p>
        <div class="mt-4 flex items-center justify-between text-xs text-muted">
          <p>点击任意位置开始打字；← → 移动光标，退格删除；输入与原文不一致的字符会变红并降低准确率。</p>
          <el-button size="small" @click="finishSession">结束并保存</el-button>
        </div>
      </UiPanel>
    </template>
  </div>
</template>
