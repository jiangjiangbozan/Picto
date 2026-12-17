<script setup lang="ts">
// 影子跟读（P2）：逐句「播放原句 → 录音跟读 → 回放自己的声音」。
// 录音只存在当前页面内存里，不落库、不上传；离开页面即释放，避免悄悄占用麦克风或磁盘。
import { ElButton, ElTag } from 'element-plus'
import { computed, onBeforeUnmount, ref, watch } from 'vue'

const props = defineProps<{ text: string }>()

type RecorderState = 'idle' | 'recording' | 'recorded' | 'unsupported' | 'error'

const MAX_RECORD_MS = 60_000

const state = ref<RecorderState>('idle')
const errorText = ref('')
const audioUrl = ref('')
const durationMs = ref(0)

let recorder: MediaRecorder | null = null
let stream: MediaStream | null = null
let chunks: BlobPart[] = []
let startedAt = 0
let timer: ReturnType<typeof setTimeout> | undefined
/** 每次开始/切换句子都递增；onstop 是异步的，旧会话不能把新句子的状态改成已录音。 */
let session = 0

const supported = computed(() => typeof navigator !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia) && typeof MediaRecorder !== 'undefined')

function clearRecording(): void {
  if (audioUrl.value) URL.revokeObjectURL(audioUrl.value)
  audioUrl.value = ''
  durationMs.value = 0
}

function stopTracks(): void {
  stream?.getTracks().forEach((track) => track.stop())
  stream = null
}

function stopRecording(): void {
  if (timer) clearTimeout(timer)
  timer = undefined
  if (recorder && recorder.state !== 'inactive') recorder.stop()
}

async function startRecording(): Promise<void> {
  if (!supported.value) {
    state.value = 'unsupported'
    errorText.value = '当前浏览器不支持录音；请用 Chrome/Edge 桌面版并允许麦克风权限。'
    return
  }
  clearRecording()
  errorText.value = ''
  state.value = 'idle'
  const currentSession = ++session
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    chunks = []
    recorder = new MediaRecorder(stream)
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) chunks.push(event.data)
    }
    recorder.onstop = () => {
      if (currentSession !== session) {
        stopTracks()
        recorder = null
        return
      }
      const blob = new Blob(chunks, { type: recorder?.mimeType || 'audio/webm' })
      if (blob.size > 0) {
        audioUrl.value = URL.createObjectURL(blob)
        durationMs.value = Math.max(0, Date.now() - startedAt)
        state.value = 'recorded'
      } else {
        state.value = 'error'
        errorText.value = '没有录到声音：请检查麦克风输入设备。'
      }
      stopTracks()
      recorder = null
    }
    recorder.onerror = () => {
      if (currentSession !== session) return
      state.value = 'error'
      errorText.value = '录音失败：浏览器录音器报错。'
      stopTracks()
      recorder = null
    }
    startedAt = Date.now()
    recorder.start()
    state.value = 'recording'
    timer = setTimeout(stopRecording, MAX_RECORD_MS)
  } catch (error) {
    if (currentSession !== session) return
    state.value = 'error'
    errorText.value = error instanceof Error ? `无法开始录音：${error.message}` : '无法开始录音，请检查麦克风权限。'
    stopTracks()
  }
}

watch(
  () => props.text,
  () => {
    session += 1
    stopRecording()
    clearRecording()
    state.value = supported.value ? 'idle' : 'unsupported'
    errorText.value = ''
  },
)

onBeforeUnmount(() => {
  session += 1
  stopRecording()
  clearRecording()
  stopTracks()
})

function formatDuration(ms: number): string {
  return `${(ms / 1000).toFixed(1)}s`
}
</script>

<template>
  <div class="mt-2 flex flex-wrap items-center gap-2 rounded-control border border-dashed border-border px-2 py-1.5 text-xs">
    <span class="text-muted">影子跟读</span>
    <ElTag v-if="state === 'recording'" size="small" type="danger" effect="light">录音中</ElTag>
    <ElTag v-else-if="state === 'recorded'" size="small" type="success" effect="light">{{ formatDuration(durationMs) }}</ElTag>
    <ElButton
      v-if="state !== 'recording'"
      size="small"
      plain
      :disabled="!supported"
      @click="startRecording"
    >
      {{ state === 'recorded' ? '重录' : '跟读录音' }}
    </ElButton>
    <ElButton v-else size="small" type="danger" plain @click="stopRecording">结束跟读</ElButton>
    <audio v-if="audioUrl" class="h-8 max-w-full" controls :src="audioUrl" />
    <span v-if="errorText" class="text-danger">{{ errorText }}</span>
    <span v-else-if="!supported" class="text-muted">当前浏览器不支持录音</span>
  </div>
</template>
