<script setup lang="ts">
// @description 口语作答卡：录音、Part 2 计时、回放与四项自评。
// 需求背景：口语此前只有一个文本框，无法回听也就无法改进发音与流利度。
// 录音落 IndexedDB（speakingRecordings），只存本机；本组件不参与评分，
// 自评由考生自己打 1–5 分，避免把规则判断伪装成考官分数。
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { ElButton, ElInput, ElMessage, ElMessageBox, ElRate, ElTag } from 'element-plus'
import type { ExamQuestion, SpeakingRatings, SpeakingRecording } from '@/models/exam'
import { SPEAKING_RATING_LABELS } from '@/models/exam'
import { speakingService } from '@/services/speakingService'

const props = defineProps<{
  question: ExamQuestion
  attemptId: string
  response: string
  readonly?: boolean
}>()

const emit = defineEmits<{ 'update:response': [value: string] }>()

/** 官方 Part 2 节奏：1 分钟准备、2 分钟作答。 */
const PREP_SECONDS = 60
const SPEAK_SECONDS = 120
const RATING_KEYS: Array<keyof SpeakingRatings> = ['fluency', 'vocabulary', 'grammar', 'pronunciation']

const recording = ref(false)
const phase = ref<'idle' | 'prep' | 'speaking'>('idle')
const remaining = ref(0)
const elapsedMs = ref(0)
const audioUrl = ref('')
const savedAt = ref<number | null>(null)
const ratings = reactive<SpeakingRatings>({ fluency: 0, vocabulary: 0, grammar: 0, pronunciation: 0 })

let recorder: MediaRecorder | null = null
let chunks: Blob[] = []
let startedAt = 0
let tickHandle = 0
let countdownHandle = 0

const timerText = computed(() => {
  if (phase.value === 'prep') return `准备 ${remaining.value} 秒`
  if (phase.value === 'speaking') return `作答 ${remaining.value} 秒`
  if (recording.value) return `录音 ${Math.ceil(elapsedMs.value / 1000)} 秒`
  return ''
})

const hasRating = computed(() => RATING_KEYS.some((key) => ratings[key] > 0))

function applyRecord(record: SpeakingRecording): void {
  clearAudioUrl()
  savedAt.value = record.createdAt
  audioUrl.value = URL.createObjectURL(record.blob)
  if (record.ratings) Object.assign(ratings, record.ratings)
}

async function loadExisting(): Promise<void> {
  const existing = await speakingService.get(props.attemptId, props.question.id)
  if (existing) applyRecord(existing)
}

function clearAudioUrl(): void {
  if (audioUrl.value) URL.revokeObjectURL(audioUrl.value)
  audioUrl.value = ''
}

function stopTicker(): void {
  if (tickHandle) window.clearInterval(tickHandle)
  tickHandle = 0
}

function stopCountdown(): void {
  if (countdownHandle) window.clearInterval(countdownHandle)
  countdownHandle = 0
}

async function beginRecording(): Promise<void> {
  if (recording.value) return
  if (typeof MediaRecorder === 'undefined') {
    ElMessage.error('当前浏览器不支持录音，请改用 Chrome 或 Edge')
    return
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    chunks = []
    recorder = new MediaRecorder(stream)
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) chunks.push(event.data)
    }
    recorder.onstop = () => {
      stream.getTracks().forEach((track) => track.stop())
      recording.value = false
      stopTicker()
      void persistRecording()
    }
    recorder.start()
    recording.value = true
    startedAt = Date.now()
    elapsedMs.value = 0
    tickHandle = window.setInterval(() => {
      elapsedMs.value = Date.now() - startedAt
    }, 200)
  } catch (error) {
    ElMessage.error(error instanceof Error ? `无法开始录音：${error.message}` : '无法开始录音')
  }
}

async function persistRecording(): Promise<void> {
  const type = recorder?.mimeType || 'audio/webm'
  const blob = new Blob(chunks, { type })
  chunks = []
  if (blob.size === 0) {
    ElMessage.warning('没有录到声音，请检查麦克风权限')
    return
  }
  const durationMs = Date.now() - startedAt
  clearAudioUrl()
  const record = await speakingService.save({
    attemptId: props.attemptId,
    questionId: props.question.id,
    blob,
    durationMs,
  })
  applyRecord(record)
  ElMessage.success('录音已保存到本机')
}

function stopRecording(): void {
  recorder?.stop()
}

function onToggleRecording(): void {
  if (props.readonly) return
  if (recording.value) {
    stopCountdown()
    phase.value = 'idle'
    stopRecording()
    return
  }
  void beginRecording()
}

function startPart2(): void {
  if (recording.value) return
  phase.value = 'prep'
  remaining.value = PREP_SECONDS
  stopCountdown()
  countdownHandle = window.setInterval(() => {
    remaining.value = Math.max(0, remaining.value - 1)
    if (remaining.value > 0) return
    if (phase.value === 'prep') {
      phase.value = 'speaking'
      remaining.value = SPEAK_SECONDS
      void beginRecording()
      return
    }
    phase.value = 'idle'
    stopCountdown()
    stopRecording()
  }, 1000)
}

function cancelPart2(): void {
  stopCountdown()
  phase.value = 'idle'
  remaining.value = 0
  if (recording.value) stopRecording()
}

async function onRate(key: keyof SpeakingRatings, value: number): Promise<void> {
  ratings[key] = value
  if (savedAt.value === null) {
    ElMessage.warning('先录一段再自评，否则评分没有对应的录音')
    return
  }
  const ok = await speakingService.rate(props.attemptId, props.question.id, { ...ratings })
  if (!ok) ElMessage.warning('找不到对应录音，请重新录制')
}

async function onRemove(): Promise<void> {
  try {
    await ElMessageBox.confirm('删除后无法恢复（录音不会进备份），确定删除这段录音？', '删除录音', {
      confirmButtonText: '删除',
      cancelButtonText: '取消',
      type: 'warning',
    })
  } catch {
    return
  }
  await speakingService.remove(props.attemptId, props.question.id)
  clearAudioUrl()
  savedAt.value = null
  RATING_KEYS.forEach((key) => {
    ratings[key] = 0
  })
}

onMounted(() => {
  void loadExisting()
})

onBeforeUnmount(() => {
  stopTicker()
  stopCountdown()
  if (recording.value) recorder?.stop()
  clearAudioUrl()
})
</script>

<template>
  <div class="rounded-card border border-border bg-surface p-4 shadow-card transition-shadow duration-200 hover:shadow-pop">
    <div class="flex items-start gap-3">
      <span
        class="mt-0.5 inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full bg-primary-soft px-1.5 text-xs font-bold tabular-nums text-primary"
      >
        {{ question.number }}
      </span>
      <p class="flex-1 text-sm leading-relaxed text-text">{{ question.prompt }}</p>
    </div>

    <ul v-if="question.bullets?.length" class="mt-2 list-disc space-y-1 pl-5 text-xs text-muted">
      <li v-for="bullet in question.bullets" :key="bullet">{{ bullet }}</li>
    </ul>

    <div class="mt-3 flex flex-wrap items-center gap-2 rounded-control bg-surface-muted px-3 py-2">
      <ElButton
        :type="recording ? 'danger' : 'primary'"
        size="small"
        :disabled="readonly"
        @click="onToggleRecording"
      >
        {{ recording ? '停止录音' : savedAt ? '重新录音' : '开始录音' }}
      </ElButton>
      <ElButton v-if="!readonly && !recording" size="small" @click="startPart2">模拟 Part 2（1 分钟准备 + 2 分钟作答）</ElButton>
      <ElButton v-if="phase !== 'idle'" size="small" @click="cancelPart2">取消计时</ElButton>
      <ElTag v-if="timerText" size="small" type="warning">{{ timerText }}</ElTag>
      <span v-else class="text-xs text-muted">录音只存本机，不随备份迁移</span>
    </div>

    <audio v-if="audioUrl" class="mt-3 w-full" controls :src="audioUrl" />

    <div v-if="audioUrl" class="mt-2 flex flex-wrap items-center gap-2">
      <ElButton text size="small" @click="onRemove">删除录音</ElButton>
      <ElTag v-if="hasRating" size="small" type="success">已自评</ElTag>
    </div>

    <div v-if="audioUrl" class="mt-3 grid gap-2 sm:grid-cols-2">
      <div v-for="key in RATING_KEYS" :key="key" class="flex items-center justify-between gap-2 text-xs text-muted">
        <span>{{ SPEAKING_RATING_LABELS[key] }}</span>
        <ElRate :model-value="ratings[key]" :max="5" size="small" @update:model-value="(value) => onRate(key, value)" />
      </div>
    </div>

    <div class="mt-3">
      <ElInput
        :model-value="response"
        type="textarea"
        :autosize="{ minRows: 3, maxRows: 8 }"
        placeholder="记录本题要点（可选）：关键词、想用的句式"
        :disabled="readonly"
        @update:model-value="(value: string) => emit('update:response', value)"
      />
      <p class="mt-1 text-xs text-muted">要点只是提示，不计入分数；口语不自动评分。</p>
    </div>
  </div>
</template>
