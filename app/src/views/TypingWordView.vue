<script setup lang="ts">
/**
 * @description 单词打字练习（覆盖式，无输入框）：看中文释义打英文单词，
 * 打出的字符覆盖在单词上：正确变绿、错误变红、当前位置高亮（大小写不敏感）。
 * 隐藏输入框只负责捕获按键；首个按键开始计时，速度与准确率实时更新。
 * 完全打对自动进入下一词；打错可按退格修正，或回车跳过（计错误）。
 */
import { ElAlert, ElButton, ElProgress, ElResult, ElTag } from 'element-plus'
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import {
  computeRollingWpm,
  computeTypingStats,
  createTypingBuffer,
  deleteAt,
  errorSuggestion,
  insertCharAt,
  isBufferCorrect,
  isCharMatch,
  moveCursor,
  round1,
  topErrorChars,
} from '@/core/typing'
import type { TypingBuffer } from '@/core/typing'
import type { Entry } from '@/models/word-pack'
import { getPack } from '@/packs/environment-60'
import { settingsService } from '@/services/settingsService'
import { typingService } from '@/services/typingService'
import UiPanel from '@/components/ui/UiPanel.vue'

const ROUND_SIZE = 10

interface RenderChar {
  ch: string
  state: 'correct' | 'wrong' | 'current' | 'rest'
}

const pack = getPack()

const round = ref<Entry[]>([])
const currentIndex = ref(0)
/** 逐字符缓冲区与光标位置：方向键只移动光标，打字覆盖光标处字符。 */
const buffer = ref<TypingBuffer>(createTypingBuffer(0))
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
const hiddenInput = ref<HTMLInputElement | null>(null)
/** 每次敲击的时间戳（含错误字符），用于滚动窗口实时速度。 */
const keystrokeTimes = ref<number[]>([])
/** 本轮打错字符分布（字符 → 次数），用于常错字符统计。 */
const errorCounts = ref<Record<string, number>>({})
let ticker: ReturnType<typeof setInterval> | undefined

const current = computed<Entry | undefined>(() => round.value[currentIndex.value])
const targetChars = computed<string[]>(() => [...(current.value?.lemma ?? '')])
const cursorAtEnd = computed(() => buffer.value.cursor >= targetChars.value.length)
const progress = computed(() => `${currentIndex.value + 1} / ${round.value.length}`)
const progressPercent = computed(() =>
  round.value.length === 0 ? 0 : Math.round(((currentIndex.value + (finished.value ? 1 : 0)) / round.value.length) * 100),
)

/** 实时指标：速度用滚动窗口估算（5 秒窗口），准确率为累计口径。 */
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

/** 逐字符渲染当前单词：显示缓冲区字符（大小写不敏感判色），光标处叠加可见竖线。 */
const renderChars = computed<RenderChar[]>(() => {
  const typed = buffer.value.typed
  return targetChars.value.map((ch, index) => {
    const typedChar = typed[index]
    if (typedChar !== null && typedChar !== undefined) {
      return { ch: typedChar, state: isCharMatch(typedChar, ch, true) ? 'correct' : 'wrong' }
    }
    if (index === buffer.value.cursor) return { ch, state: 'current' }
    return { ch, state: 'rest' }
  })
})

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

function focusInput(): void {
  // preventScroll：隐藏输入框聚焦不应引起页面滚动。
  nextTick(() => hiddenInput.value?.focus({ preventScroll: true }))
}

function resetBuffer(): void {
  buffer.value = createTypingBuffer(targetChars.value.length)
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
  totalChars.value += 1
  keystrokeTimes.value.push(Date.now())
  const targetChar = target[state.cursor]
  if (targetChar === undefined) {
    // 光标已在末尾：超出的字符按错误计，不写入缓冲区。
    errors.value += 1
    errorCounts.value[ch] = (errorCounts.value[ch] ?? 0) + 1
    return
  }
  if (isCharMatch(ch, targetChar, true)) {
    correctChars.value += 1
  } else {
    errors.value += 1
    errorCounts.value[ch] = (errorCounts.value[ch] ?? 0) + 1
  }
  buffer.value = insertCharAt(state, ch)
  // 覆盖修正后全部字符正确 → 自动进入下一词（与在线打字测试一致）。
  if (isBufferCorrect(buffer.value, target.join(''), true)) advance()
}

function advance(): void {
  if (currentIndex.value + 1 >= round.value.length) {
    void finishRound()
  } else {
    currentIndex.value += 1
    resetBuffer()
  }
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
  if (event.key === 'Enter') {
    event.preventDefault()
    startTimerIfNeeded()
    if (!isBufferCorrect(state, targetChars.value.join(''), true)) {
      // 打错或未打满时回车：跳过该词并计一次错误。
      errors.value += 1
      wrongWordCount.value += 1
    }
    advance()
    return
  }
  if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
    event.preventDefault()
    handleTypedChar(event.key)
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
      errorCounts: { ...errorCounts.value },
    })
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : String(error)
  }
}

function restart(): void {
  round.value = sampleRound()
  currentIndex.value = 0
  resetBuffer()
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
  keystrokeTimes.value = []
  errorCounts.value = {}
  stopTicker()
  focusInput()
}

onMounted(async () => {
  goal.value = await settingsService.getTypingGoalWpm()
  round.value = sampleRound()
  resetBuffer()
})

onBeforeUnmount(stopTicker)
</script>

<template>
  <div class="flex flex-col gap-6">
    <div class="flex items-center justify-between">
      <h1 class="text-xl font-bold">单词打字</h1>
      <RouterLink to="/typing" class="no-underline">
        <el-button link type="primary">返回打字练习</el-button>
      </RouterLink>
    </div>

    <template v-if="finished">
      <UiPanel class="text-sm">
        <el-result icon="success" title="本轮完成">
          <template #sub-title>
            <p class="text-muted">
              速度 <strong class="text-2xl text-text">{{ lastWpm }}</strong> WPM ·
              准确率 <strong class="text-2xl text-text">{{ Math.round(lastAccuracy * 100) }}%</strong>
            </p>
          </template>
          <template #extra>
            <div class="mx-auto max-w-sm text-left">
              <p class="mb-1 text-muted">错误 {{ errors }} 次（含跳过的词 {{ wrongWordCount }} 个）</p>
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
                <el-button type="primary" @click="restart">再来一轮</el-button>
                <RouterLink to="/typing" class="no-underline">
                  <el-button>返回入口</el-button>
                </RouterLink>
              </div>
              <p v-if="errorMessage" class="mt-2 text-danger">{{ errorMessage }}</p>
            </div>
          </template>
        </el-result>
      </UiPanel>
    </template>

    <template v-else>
      <div class="flex items-center justify-between gap-3 text-sm text-muted">
        <span>第 {{ progress }} 词</span>
        <span class="flex-1">
          <el-progress :percentage="progressPercent" :stroke-width="8" :show-text="false" />
        </span>
        <span>
          速度 <strong class="text-text">{{ liveStats.wpm }}</strong> WPM ·
          准确率 <strong class="text-text">{{ Math.round(liveStats.accuracy * 100) }}%</strong>
          <span class="ml-2">（目标 {{ goal }} WPM）</span>
        </span>
      </div>

      <UiPanel class="typing-surface relative cursor-text p-8" @click="focusInput">
        <!-- 隐藏输入框只用于捕获按键；fixed 定位在视口中央，聚焦时浏览器无需滚动即可显示，
             页面位置不会因输入框位置而跳动。 -->
        <input
          ref="hiddenInput"
          type="text"
          class="fixed left-1/2 top-1/2 h-px w-px opacity-0"
          autocomplete="off"
          autocapitalize="off"
          autocorrect="off"
          spellcheck="false"
          aria-label="单词输入（隐藏）"
          @input="onNativeInput"
          @keydown="onKeydown"
        />
        <p class="mb-1 text-center text-2xl font-bold text-text">{{ current?.meaningZh }}</p>
        <p class="mb-6 text-center text-sm text-muted">{{ current?.pos }} · 打出对应的英文单词（不分大小写）</p>
        <p class="select-none text-center font-ielts text-4xl tracking-widest">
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
        <p class="mt-6 text-center text-xs text-muted">
          点击任意位置开始打字；← → 移动光标，退格删除，完全打对自动进入下一词，回车跳过当前词。
        </p>
      </UiPanel>
    </template>
  </div>
</template>
