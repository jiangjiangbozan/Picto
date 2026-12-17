<script setup lang="ts">
// 句级精听（/exam/listen/:paperId）：把听力原文切成单句，逐句播放 → 听写 → 对答案。
// 需求背景：整段播放只能测「听懂大意」，听不出连读与弱读；逐句听写才能暴露具体漏听点。
// 音频说明：真实音频没有时间戳，无法按句切分，因此逐句播放仍走浏览器语音合成；
// 页面明确标注这一点，不把 TTS 说成真题音频。
import { computed, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElButton, ElEmpty, ElInput, ElOption, ElSelect, ElTag } from 'element-plus'
import type { ExamPaper, ExamPart } from '@/models/exam'
import { splitTranscriptSentences } from '@/core/sentence'
import { examService } from '@/services/examService'
import { normalizeExamAnswer } from '@/core/exam'
import { speakEnglishWithControls, type SpeechHandle } from '@/utils/speech'
import ShadowingRecorder from '@/components/listening/ShadowingRecorder.vue'

const route = useRoute()
const router = useRouter()
const paperId = String(route.params.paperId ?? '')

const paper = ref<ExamPaper | null>(null)
const loading = ref(true)
const error = ref('')
const partIndex = ref(0)
const rate = ref('0.9')
const answers = reactive<Record<string, string>>({})
const results = reactive<Record<string, boolean>>({})
const playingKey = ref('')

let speech: SpeechHandle | null = null

const listeningSection = computed(() => paper.value?.sections.find((section) => section.module === 'listening') ?? null)
const parts = computed<ExamPart[]>(() =>
  (listeningSection.value?.parts ?? []).filter((part) => (part.audio?.transcript ?? '').trim().length > 0),
)
const activePart = computed<ExamPart | undefined>(() => parts.value[partIndex.value])
const sentences = computed(() => {
  const transcript = activePart.value?.audio?.transcript ?? ''
  return splitTranscriptSentences(transcript).map((sentence, index) => ({ ...sentence, key: `${partIndex.value}-${index}` }))
})
const checkedCount = computed(() => sentences.value.filter((sentence) => results[sentence.key] !== undefined).length)
const correctCount = computed(() => sentences.value.filter((sentence) => results[sentence.key] === true).length)

async function load(): Promise<void> {
  loading.value = true
  try {
    paper.value = await examService.loadPaper(paperId)
  } catch (err) {
    error.value = err instanceof Error ? err.message : '套题加载失败'
  } finally {
    loading.value = false
  }
}

function stopSpeech(): void {
  speech?.stop()
  speech = null
  playingKey.value = ''
}

function playSentence(key: string, text: string): void {
  if (playingKey.value === key) {
    stopSpeech()
    return
  }
  stopSpeech()
  const handle = speakEnglishWithControls(text, Number(rate.value) || 0.9, () => {
    playingKey.value = ''
    speech = null
  })
  if (!handle) return
  speech = handle
  playingKey.value = key
}

function checkSentence(key: string, text: string): void {
  const answer = (answers[key] ?? '').trim()
  if (answer.length === 0) return
  results[key] = normalizeExamAnswer(answer) === normalizeExamAnswer(text)
}

/** 逐句「听写答案」的容错只做大小写与标点；不做拼写近似，避免把听错判对。 */
function revealSentence(key: string): void {
  if (results[key] === undefined) results[key] = false
}

function switchPart(index: number): void {
  stopSpeech()
  partIndex.value = index
}

onMounted(() => {
  void load()
})

onBeforeUnmount(() => {
  stopSpeech()
})
</script>

<template>
  <div class="space-y-4 pb-8">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <ElButton text size="small" @click="router.push(`/exam/run/${paperId}`)">回到作答页</ElButton>
        <h1 class="text-lg font-semibold text-text">句级精听</h1>
        <p class="mt-1 text-xs text-muted">
          逐句播放、逐句听写；判分只做大小写与标点容错。逐句音源为浏览器语音朗读，不是真题录音。
        </p>
      </div>
      <div class="flex items-center gap-2 text-xs text-muted">
        <span>语速</span>
        <ElSelect v-model="rate" size="small" class="w-24">
          <ElOption label="0.7x" value="0.7" />
          <ElOption label="0.8x" value="0.8" />
          <ElOption label="0.9x" value="0.9" />
          <ElOption label="1.0x" value="1" />
        </ElSelect>
      </div>
    </div>

    <p v-if="loading" class="text-sm text-muted">正在加载套题…</p>
    <p v-else-if="error" class="text-sm text-danger">{{ error }}</p>
    <ElEmpty v-else-if="parts.length === 0" description="这套题没有听力原文，无法做句级精听" />

    <template v-else>
      <div class="flex flex-wrap gap-2">
        <button
          v-for="(part, index) in parts"
          :key="part.id"
          type="button"
          class="rounded-full px-3 py-1.5 text-xs font-medium transition-colors duration-200"
          :class="index === partIndex ? 'bg-primary-fill text-on-primary' : 'bg-surface-muted text-muted hover:text-text'"
          @click="switchPart(index)"
        >
          {{ part.title }}
        </button>
      </div>

      <div class="rounded-card border border-border bg-surface p-4 shadow-card">
        <div class="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
          <span>{{ activePart?.title }} · 共 {{ sentences.length }} 句</span>
          <span>已检查 {{ checkedCount }} · 正确 {{ correctCount }}</span>
        </div>

        <ul class="mt-3 space-y-3">
          <li v-for="(sentence, index) in sentences" :key="sentence.key" class="rounded-control bg-surface-muted p-3">
            <div class="flex flex-wrap items-center gap-2">
              <span class="font-mono text-xs text-muted">{{ index + 1 }}</span>
              <ElTag v-if="sentence.speaker" size="small" type="info">{{ sentence.speaker }}</ElTag>
              <ElButton size="small" @click="playSentence(sentence.key, sentence.text)">
                {{ playingKey === sentence.key ? '停止' : '播放本句' }}
              </ElButton>
              <ElTag v-if="results[sentence.key] === true" size="small" type="success">正确</ElTag>
              <ElTag v-else-if="results[sentence.key] === false" size="small" type="danger">有出入</ElTag>
              <ElButton v-if="results[sentence.key] === undefined" text size="small" @click="revealSentence(sentence.key)">
                不会，看答案
              </ElButton>
            </div>
            <ElInput
              v-model="answers[sentence.key]"
              class="mt-2"
              size="small"
              placeholder="听到什么就写什么，Enter 检查"
              @keyup.enter="checkSentence(sentence.key, sentence.text)"
            />
            <p
              v-if="results[sentence.key] !== undefined"
              class="mt-1 text-xs leading-5"
              :class="results[sentence.key] ? 'text-success' : 'text-text'"
            >
              原文：{{ sentence.text }}
            </p>
            <ShadowingRecorder :text="sentence.text" />
          </li>
        </ul>
      </div>
    </template>
  </div>
</template>
