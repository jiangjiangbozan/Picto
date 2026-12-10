<script setup lang="ts">
/**
 * @description 词汇 TTS 听写页（PRD 8.1）：配置（模式 / 严格开关 / 题量）→ 逐题听写 → 结果页。
 * - 听写结果只写 dictationLogs 独立统计，不触发 SRS 评分；
 * - 普通模式允许重播，严格模式每段音频仅允许播放一次（词-句-词三连播算一段）；
 * - 判分只接受词条明确列出的词形，大小写不敏感。
 */
import { Headset } from '@element-plus/icons-vue'
import {
  ElAlert,
  ElButton,
  ElInput,
  ElOption,
  ElProgress,
  ElRadio,
  ElRadioGroup,
  ElSelect,
  ElSwitch,
} from 'element-plus'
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
import { hasEnglishVoice, speakEnglishSequence, warmupSpeechVoices } from '@/utils/speech'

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

// 语音能力诊断：不支持合成或缺英文语音包时，配置区给出明确提示（避免"播放无声"不知所措）。
const speechAvailable = ref(true)
const englishVoice = ref(true)

const isStrict = computed(() => policy.value === 'strict')
/** 严格模式开关（el-switch 绑定布尔，映射到 DictationPolicy）。 */
const strictOn = computed({
  get: () => policy.value === 'strict',
  set: (value: boolean) => {
    policy.value = value ? 'strict' : 'relaxed'
  },
})
const canPlay = computed(() => policy.value === 'relaxed' || !played.value)
const currentEntry = computed(() => roundEntries.value[roundIndex.value])
const playbackTexts = computed(() =>
  currentEntry.value ? buildPlaybackTexts(currentEntry.value, mode.value) : [],
)
const roundCorrect = computed(() => roundResult.value.filter((item) => item.correct).length)
const roundTotal = computed(() => roundResult.value.length)
const roundAccuracy = computed(() => (roundTotal.value === 0 ? 0 : Math.round((roundCorrect.value / roundTotal.value) * 100)))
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
  // 多段文本（词-句-词三连播）必须走队列播放：逐段 speakEnglish 会互相 cancel 吞音。
  speakEnglishSequence(playbackTexts.value)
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

function onAnswerKeydown(event: Event): void {
  // el-input 的 keydown 事件类型为 Event | KeyboardEvent，按键判断前先收窄。
  if (!(event instanceof KeyboardEvent) || event.key !== 'Enter') return
  if (revealed.value) void nextQuestion()
  else submitAnswer()
}

function restart(): void {
  answer.value = ''
  phase.value = 'config'
}

onMounted(async () => {
  warmupSpeechVoices()
  speechAvailable.value = typeof window !== 'undefined' && 'speechSynthesis' in window
  // voices 异步加载：稍等一拍再检测英文语音包（预热回调会填充缓存）。
  await new Promise((resolve) => setTimeout(resolve, 300))
  englishVoice.value = hasEnglishVoice()
  overallStats.value = await dictationService.getOverallStats()
})
</script>

<template>
  <div class="flex flex-col gap-6">
    <div class="flex items-center justify-between">
      <h1 class="text-xl font-bold">词汇听写</h1>
      <RouterLink to="/" class="no-underline">
        <el-button link type="primary">返回首页</el-button>
      </RouterLink>
    </div>

    <!-- 配置 -->
    <section v-if="phase === 'config'" class="rounded-2xl border border-border bg-surface p-5">
      <h2 class="mb-1 text-base font-semibold">本轮设置</h2>
      <p class="mb-4 text-sm text-muted">
        听写是独立的拼写训练，不计入 SRS 复习进度，也不作为听力模考成绩。
      </p>

      <p class="mb-2 text-sm text-text">听写模式</p>
      <el-radio-group v-model="mode" class="mb-4 block">
        <div class="flex flex-col gap-2">
          <el-radio
            v-for="option in MODE_OPTIONS"
            :key="option.value"
            :value="option.value"
            border
            class="mr-0 w-full"
          >
            <span class="flex flex-col items-start py-1">
              <span class="text-text">{{ option.label }}</span>
              <span class="text-xs text-muted">{{ option.description }}</span>
            </span>
          </el-radio>
        </div>
      </el-radio-group>

      <div class="mb-4 flex flex-wrap items-center gap-6">
        <label class="flex items-center gap-2 text-sm text-text">
          <el-switch v-model="strictOn" />
          严格模式（每段音频仅播放一次）
        </label>
        <label class="flex items-center gap-2 text-sm text-text">
          题量
          <el-select v-model="count" class="w-24">
            <el-option v-for="option in COUNT_OPTIONS" :key="option" :value="option" :label="`${option} 题`" />
          </el-select>
        </label>
      </div>

      <el-button type="primary" size="large" @click="startRound">开始听写</el-button>

      <el-alert
        v-if="!speechAvailable"
        class="mt-4"
        type="warning"
        :closable="false"
        title="当前浏览器不支持语音合成，听写无法播放音频；请使用 Chrome / Edge 打开"
      />
      <el-alert
        v-else-if="!englishVoice"
        class="mt-4"
        type="warning"
        :closable="false"
        title="未检测到英文语音包：系统缺少英文 TTS 语音时播放会无声，请在系统设置安装英文语音后刷新重试"
      />

      <p v-if="overallStats && overallStats.total > 0" class="mt-4 text-sm text-muted">
        历史累计：{{ overallStats.total }} 题 · 正确率
        {{ Math.round(overallStats.accuracy * 100) }}%
      </p>
    </section>

    <!-- 听写中 -->
    <section v-else-if="phase === 'playing'" class="rounded-2xl border border-border bg-surface p-5 shadow-card">
      <div class="mb-4 flex items-center gap-3">
        <span class="rounded-full bg-primary-soft px-3 py-1 text-xs font-semibold text-primary">
          第 {{ roundIndex + 1 }} / {{ roundEntries.length }} 题
        </span>
        <el-progress
          class="flex-1"
          :percentage="Math.round(((roundIndex + (revealed ? 1 : 0)) / Math.max(roundEntries.length, 1)) * 100)"
          :stroke-width="6"
          :show-text="false"
        />
      </div>

      <div class="mb-4 flex flex-wrap items-center gap-3 rounded-2xl bg-surface-muted px-4 py-3">
        <el-button :icon="Headset" round :disabled="!canPlay" @click="play">播放音频</el-button>
        <span v-if="isStrict" class="text-xs" :class="played ? 'text-warn' : 'text-muted'">
          严格模式{{ played ? '：本段已播放，不可重播' : '：每段音频仅一次' }}
        </span>
      </div>

      <form class="space-y-4" @submit.prevent="revealed ? nextQuestion() : submitAnswer()">
        <label class="block">
          <span class="mb-1 block text-sm text-text">听到的词是？</span>
          <el-input
            v-model="answer"
            class="w-full max-w-sm"
            size="large"
            autocomplete="off"
            spellcheck="false"
            placeholder="输入拼写"
            @keydown="onAnswerKeydown"
          />
        </label>

        <el-button v-if="!revealed" type="primary" native-type="submit">提交</el-button>
        <el-button v-else type="primary" native-type="submit">
          {{ roundIndex + 1 === roundEntries.length ? '查看结果' : '下一题' }}
        </el-button>
      </form>

      <el-alert
        v-if="revealed && currentEntry"
        class="mt-4"
        :type="lastCorrect ? 'success' : 'error'"
        :closable="false"
        show-icon
      >
        <template #title>
          <span class="font-semibold">{{ lastCorrect ? '拼写正确' : '拼写错误' }}</span>
        </template>
        <p>
          正确拼写：<strong>{{ currentEntry.lemma }}</strong>
          <span v-if="currentEntry.variants.length">（可接受：{{ currentEntry.variants.join('、') }}）</span>
        </p>
        <p class="text-xs opacity-80">{{ currentEntry.meaningZh }} · {{ currentEntry.pos }}</p>
      </el-alert>
    </section>

    <!-- 结果页 -->
    <section v-else class="rounded-2xl border border-border bg-surface p-5">
      <div class="mb-4 flex items-center gap-5">
        <el-progress
          type="circle"
          :percentage="roundAccuracy"
          :width="96"
          :status="roundAccuracy === 100 ? 'success' : undefined"
        />
        <div>
          <h2 class="mb-1 text-base font-semibold">本轮结果</h2>
          <p class="text-sm text-muted">{{ roundCorrect }} / {{ roundTotal }} 正确</p>
        </div>
      </div>

      <ul v-if="wrongItems.length" class="mb-4 space-y-2">
        <li
          v-for="item in wrongItems"
          :key="item.entry.id"
          class="flex flex-wrap items-center gap-2 rounded-2xl border border-border bg-surface-muted px-3 py-2 text-sm"
        >
          <span class="font-semibold text-text">{{ item.entry.lemma }}</span>
          <span class="text-muted">{{ item.entry.meaningZh }}</span>
          <el-button
            size="small"
            :disabled="notebookAdded.has(item.entry.id)"
            @click="addWrongToNotebook(item.entry)"
          >
            {{ notebookAdded.has(item.entry.id) ? '已入生词本' : '加入生词本' }}
          </el-button>
        </li>
      </ul>
      <p v-else class="mb-4 text-sm text-success">全部拼写正确，继续保持！</p>

      <p v-if="overallStats" class="mb-4 text-sm text-muted">
        历史累计：{{ overallStats.total }} 题 · 正确率 {{ Math.round(overallStats.accuracy * 100) }}%
      </p>

      <div class="flex flex-wrap gap-2">
        <el-button type="primary" @click="restart">再来一轮</el-button>
        <RouterLink to="/" class="no-underline">
          <el-button>返回首页</el-button>
        </RouterLink>
      </div>
    </section>
  </div>
</template>
