<script setup lang="ts">
/**
 * @description 词汇 TTS 听写页（PRD 8.1）：配置（模式 / 严格开关 / 题量）→ 逐题听写 → 结果页。
 * - 听写结果只写 dictationLogs 独立统计，不触发 SRS 评分；
 * - 普通模式允许重播，严格模式每段音频仅允许播放一次（词-句-词三连播算一段）；
 * - 判分只接受词条明确列出的词形，大小写不敏感。
 */
import { computed, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import {
  buildPlaybackTexts,
  isAnswerCorrect,
  sampleEntries,
  type DictationMode,
  type DictationPolicy,
} from '@/core/dictation'
import type { Entry } from '@/models/word-pack'
import { getPack } from '@/packs/environment-60'
import { dictationService, type DictationStats } from '@/services/dictationService'
import { notebookService } from '@/services/notebookService'
import { speakEnglish } from '@/utils/speech'

type Phase = 'config' | 'playing' | 'finished'

const MODE_OPTIONS: Array<{ value: DictationMode; label: string; description: string }> = [
  { value: 'word', label: '单词听写', description: '播放单词读音，辨音拼写' },
  { value: 'context', label: '语境听写', description: '播放完整例句，定位并拼写目标词' },
  { value: 'word-context-word', label: '词-句-词', description: '先读词、再读句、最后重读词' },
]
const COUNT_OPTIONS = [5, 10, 20]

const pack = getPack()

// 本轮配置与状态。
const mode = ref<DictationMode>('word')
const policy = ref<DictationPolicy>('relaxed')
const count = ref(10)
const phase = ref<Phase>('config')
const roundEntries = ref<Entry[]>([])
const roundIndex = ref(0)
const answer = ref('')
const roundResult = ref<Array<{ entry: Entry; correct: boolean }>>([])
const played = ref(false)
const revealed = ref(false)
const lastCorrect = ref<boolean | null>(null)
const overallStats = ref<DictationStats | null>(null)

const isStrict = computed(() => policy.value === 'strict')
const canPlay = computed(() => policy.value === 'relaxed' || !played.value)
const currentEntry = computed(() => roundEntries.value[roundIndex.value])
const playbackTexts = computed(() =>
  currentEntry.value ? buildPlaybackTexts(currentEntry.value, mode.value) : [],
)
const roundCorrect = computed(() => roundResult.value.filter((item) => item.correct).length)
const roundTotal = computed(() => roundResult.value.length)
const wrongItems = computed(() => roundResult.value.filter((item) => !item.correct))
// 本轮已加入生词本的错词（防重复点击；幂等由 notebookService 兜底）。
const notebookAdded = ref(new Set<string>())

async function addWrongToNotebook(entry: Entry): Promise<void> {
  if (notebookAdded.value.has(entry.id)) return
  await notebookService.addFromEntry(entry, 'dictation')
  const next = new Set(notebookAdded.value)
  next.add(entry.id)
  notebookAdded.value = next
}

function startRound(): void {
  roundEntries.value = sampleEntries(pack.entries, count.value)
  roundIndex.value = 0
  roundResult.value = []
  answer.value = ''
  played.value = false
  revealed.value = false
  lastCorrect.value = null
  phase.value = 'playing'
}

function play(): void {
  if (!canPlay.value) return
  for (const text of playbackTexts.value) speakEnglish(text)
  played.value = true
}

function submitAnswer(): void {
  if (revealed.value || !currentEntry.value) return
  const correct = isAnswerCorrect(answer.value, currentEntry.value, false)
  lastCorrect.value = correct
  revealed.value = true
  roundResult.value.push({ entry: currentEntry.value, correct })
  void dictationService.submitAnswer({
    entryId: currentEntry.value.id,
    mode: mode.value,
    policy: policy.value,
    answer: answer.value,
    correct,
  })
}

async function nextQuestion(): Promise<void> {
  if (roundIndex.value + 1 >= roundEntries.value.length) {
    overallStats.value = await dictationService.getOverallStats()
    phase.value = 'finished'
    return
  }
  roundIndex.value += 1
  answer.value = ''
  played.value = false
  revealed.value = false
  lastCorrect.value = null
}

function onAnswerKeydown(event: KeyboardEvent): void {
  if (event.key === 'Enter') {
    if (revealed.value) void nextQuestion()
    else submitAnswer()
  }
}

function restart(): void {
  answer.value = ''
  phase.value = 'config'
}

onMounted(async () => {
  overallStats.value = await dictationService.getOverallStats()
})
</script>

<template>
  <div class="flex flex-col gap-6">
    <div class="flex items-center justify-between">
      <h1 class="text-xl font-bold">词汇听写</h1>
      <RouterLink to="/" class="text-sm text-muted underline-offset-4 hover:underline">返回首页</RouterLink>
    </div>

    <!-- 配置 -->
    <section v-if="phase === 'config'" class="rounded-2xl border border-border bg-surface p-5">
      <h2 class="mb-1 text-base font-semibold">本轮设置</h2>
      <p class="mb-4 text-sm text-muted">
        听写是独立的拼写训练，不计入 SRS 复习进度，也不作为听力模考成绩。
      </p>

      <fieldset class="mb-4">
        <legend class="mb-2 text-sm text-text">听写模式</legend>
        <div class="flex flex-col gap-2">
          <label
            v-for="option in MODE_OPTIONS"
            :key="option.value"
            class="flex cursor-pointer items-start gap-2 rounded-lg border border-border bg-surface-muted px-3 py-2 text-sm"
            :class="{ 'border-primary': mode === option.value }"
          >
            <input v-model="mode" type="radio" name="mode" :value="option.value" class="mt-1" />
            <span>
              <span class="block text-text">{{ option.label }}</span>
              <span class="block text-muted">{{ option.description }}</span>
            </span>
          </label>
        </div>
      </fieldset>

      <div class="mb-4 flex flex-wrap items-center gap-6">
        <label class="flex items-center gap-2 text-sm text-text">
          <input v-model="policy" type="checkbox" :true-value="'strict'" :false-value="'relaxed'" />
          严格模式（每段音频仅播放一次）
        </label>
        <label class="flex items-center gap-2 text-sm text-text">
          题量
          <select v-model.number="count" class="rounded-lg border border-border bg-surface-muted px-2 py-1.5 text-text">
            <option v-for="option in COUNT_OPTIONS" :key="option" :value="option">{{ option }} 题</option>
          </select>
        </label>
      </div>

      <button
        type="button"
        class="rounded-xl bg-primary px-6 py-3 text-base font-semibold text-white transition-colors duration-200 hover:bg-primary-hover"
        @click="startRound"
      >
        开始听写
      </button>

      <p v-if="overallStats && overallStats.total > 0" class="mt-4 text-sm text-muted">
        历史累计：{{ overallStats.total }} 题 · 正确率
        {{ Math.round(overallStats.accuracy * 100) }}%
      </p>
    </section>

    <!-- 听写中 -->
    <section v-else-if="phase === 'playing'" class="rounded-2xl border border-border bg-surface p-5">
      <p class="mb-4 text-sm text-muted">第 {{ roundIndex + 1 }} / {{ roundEntries.length }} 题</p>

      <div class="mb-4 flex flex-wrap items-center gap-3">
        <button
          type="button"
          class="rounded-lg border border-border bg-surface-muted px-4 py-2 text-sm text-text disabled:cursor-not-allowed disabled:opacity-50"
          :disabled="!canPlay"
          @click="play"
        >
          播放音频
        </button>
        <span v-if="isStrict" class="text-xs" :class="played ? 'text-warn' : 'text-muted'">
          严格模式{{ played ? '：本段已播放，不可重播' : '：每段音频仅一次' }}
        </span>
      </div>

      <form class="space-y-4" @submit.prevent="revealed ? nextQuestion() : submitAnswer()">
        <label class="block">
          <span class="mb-1 block text-sm text-text">听到的词是？</span>
          <input
            v-model="answer"
            type="text"
            autocomplete="off"
            spellcheck="false"
            class="w-full max-w-sm rounded-lg border border-border bg-surface-muted px-3 py-2 text-lg text-text"
            placeholder="输入拼写"
            @keydown="onAnswerKeydown"
          />
        </label>

        <div class="flex flex-wrap gap-2">
          <button
            v-if="!revealed"
            type="submit"
            class="rounded-lg bg-primary px-5 py-2 text-sm font-semibold text-white transition-colors duration-200 hover:bg-primary-hover"
          >
            提交
          </button>
          <button
            v-else
            type="submit"
            class="rounded-lg bg-primary px-5 py-2 text-sm font-semibold text-white transition-colors duration-200 hover:bg-primary-hover"
          >
            {{ roundIndex + 1 === roundEntries.length ? '查看结果' : '下一题' }}
          </button>
        </div>
      </form>

      <div v-if="revealed && currentEntry" class="mt-4 rounded-lg bg-surface-muted p-4 text-sm">
        <p :class="lastCorrect ? 'text-success' : 'text-danger'" class="mb-2 font-semibold">
          {{ lastCorrect ? '拼写正确' : '拼写错误' }}
        </p>
        <p class="text-text">
          正确拼写：<strong>{{ currentEntry.lemma }}</strong>
          <span v-if="currentEntry.variants.length" class="text-muted">
            （可接受：{{ currentEntry.variants.join('、') }}）
          </span>
        </p>
        <p class="text-muted">{{ currentEntry.meaningZh }} · {{ currentEntry.pos }}</p>
      </div>
    </section>

    <!-- 结果页 -->
    <section v-else class="rounded-2xl border border-border bg-surface p-5">
      <h2 class="mb-1 text-base font-semibold">本轮结果</h2>
      <p class="mb-4 text-sm text-muted">
        {{ roundCorrect }} / {{ roundTotal }} 正确
        <span v-if="roundTotal">（正确率 {{ Math.round((roundCorrect / roundTotal) * 100) }}%）</span>
      </p>

      <ul v-if="wrongItems.length" class="mb-4 space-y-2">
        <li
          v-for="item in wrongItems"
          :key="item.entry.id"
          class="flex flex-wrap items-center gap-2 rounded-lg bg-surface-muted px-3 py-2 text-sm"
        >
          <span class="font-semibold text-text">{{ item.entry.lemma }}</span>
          <span class="text-muted">{{ item.entry.meaningZh }}</span>
          <button
            type="button"
            class="rounded-md border border-border px-2 py-0.5 text-xs text-text transition-colors duration-200 hover:border-primary disabled:cursor-not-allowed disabled:opacity-60"
            :disabled="notebookAdded.has(item.entry.id)"
            @click="addWrongToNotebook(item.entry)"
          >
            {{ notebookAdded.has(item.entry.id) ? '已入生词本' : '加入生词本' }}
          </button>
        </li>
      </ul>
      <p v-else class="mb-4 text-sm text-success">全部拼写正确，继续保持！</p>

      <p v-if="overallStats" class="mb-4 text-sm text-muted">
        历史累计：{{ overallStats.total }} 题 · 正确率 {{ Math.round(overallStats.accuracy * 100) }}%
      </p>

      <div class="flex flex-wrap gap-2">
        <button
          type="button"
          class="rounded-lg bg-primary px-5 py-2 text-sm font-semibold text-white transition-colors duration-200 hover:bg-primary-hover"
          @click="restart"
        >
          再来一轮
        </button>
        <RouterLink
          to="/"
          class="rounded-lg border border-border bg-surface-muted px-5 py-2 text-sm text-text no-underline transition-colors duration-200"
        >
          返回首页
        </RouterLink>
      </div>
    </section>
  </div>
</template>
