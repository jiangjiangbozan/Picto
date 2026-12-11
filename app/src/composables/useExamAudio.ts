// 机考听力音轨（从 ExamRunView 拆出）：优先播放资料库绑定的真实音频，
// 未绑定音频时用浏览器语音合成朗读原文；切换题组/分项时停止并释放旧 URL。
import { computed, onBeforeUnmount, ref, watch, type ComputedRef } from 'vue'
import { ElMessage } from 'element-plus'
import type { ExamPart } from '@/models/exam'
import { libraryService } from '@/services/libraryService'
import { getSpeechStatus, shouldWarnMissingEnglishVoice, speakEnglishWithControls, type SpeechHandle } from '@/utils/speech'

export function useExamAudio(currentPart: ComputedRef<ExamPart | undefined>) {
  const audioState = ref<'idle' | 'playing' | 'paused'>('idle')
  const audioRate = ref('0.9')
  const showTranscript = ref(false)
  /** 资料库音频的临时对象 URL：绑定 resourceId 时加载，切换题组或卸载时释放。 */
  const audioUrl = ref('')
  /** 打包文件路径 404 时不再让 <audio> 静默失败，回退 TTS。 */
  const audioFileFailed = ref(false)
  let speech: SpeechHandle | null = null
  let lastSpeechWarningAt = 0
  /** 切换题组时旧请求可能后返回，用令牌丢弃过期结果。 */
  let loadToken = 0

  const playLabel = computed(() => {
    if (audioState.value === 'playing') return '暂停'
    if (audioState.value === 'paused') return '继续'
    return '播放'
  })
  /** 有真实音频（打包文件或资料库 Blob）时不再退回 TTS；加载失败则回退。 */
  const hasRealAudio = computed(
    () => !audioFileFailed.value && (Boolean(currentPart.value?.audio?.file) || audioUrl.value !== ''),
  )

  async function loadAudioResource(): Promise<void> {
    loadToken += 1
    const token = loadToken
    if (audioUrl.value) {
      URL.revokeObjectURL(audioUrl.value)
      audioUrl.value = ''
    }
    const resourceId = currentPart.value?.audio?.resourceId
    if (!resourceId) return
    try {
      const resource = await libraryService.getResource(resourceId)
      if (token !== loadToken) return
      if (!resource) {
        ElMessage.warning('绑定的音频已不在资料库，请回套题列表重新绑定')
        return
      }
      audioUrl.value = URL.createObjectURL(resource.blob)
    } catch {
      if (token !== loadToken) return
      ElMessage.warning('音频资源读取失败，已切换到语音朗读原文')
    }
  }

  /** <audio> 加载失败（404 / 格式不支持）时由视图调用。 */
  function onAudioError(): void {
    if (!currentPart.value?.audio?.file || audioFileFailed.value) return
    audioFileFailed.value = true
    ElMessage.warning('音频文件加载失败，已切换到语音朗读原文')
  }

  function warnSpeechIfNeeded(): void {
    const status = getSpeechStatus()
    const now = Date.now()
    if (now - lastSpeechWarningAt < 8000) return
    if (!status.supported) {
      lastSpeechWarningAt = now
      ElMessage.warning('当前浏览器不支持语音合成，请查看听力原文')
      showTranscript.value = true
      return
    }
    if (shouldWarnMissingEnglishVoice()) {
      lastSpeechWarningAt = now
      ElMessage.warning('未检测到英文语音包，听力朗读可能无声；请查看听力原文或绑定本地音频')
      showTranscript.value = true
    }
  }

  function toggleAudio(): void {
    const part = currentPart.value
    if (!part?.audio) return
    // 真实音频由 <audio> 原生控件接管，TTS 只负责无音频或加载失败时的兜底。
    if (!audioFileFailed.value && (part.audio.file || audioUrl.value)) return
    if (audioState.value === 'playing') {
      speech?.pause()
      audioState.value = 'paused'
      return
    }
    if (audioState.value === 'paused') {
      speech?.resume()
      audioState.value = 'playing'
      return
    }
    warnSpeechIfNeeded()
    const rate = Number(audioRate.value) || 0.9
    speech = speakEnglishWithControls(part.audio.transcript, rate, () => {
      audioState.value = 'idle'
      speech = null
    })
    if (!speech) {
      ElMessage.warning('当前浏览器不支持语音合成，请查看听力原文')
      showTranscript.value = true
      return
    }
    audioState.value = 'playing'
  }

  function stopAudio(): void {
    speech?.stop()
    speech = null
    audioState.value = 'idle'
  }

  watch(
    () => currentPart.value?.id,
    () => {
      stopAudio()
      audioFileFailed.value = false
      void loadAudioResource()
    },
    { immediate: true },
  )

  onBeforeUnmount(() => {
    stopAudio()
    loadToken += 1
    if (audioUrl.value) URL.revokeObjectURL(audioUrl.value)
  })

  return {
    audioState,
    audioRate,
    showTranscript,
    audioUrl,
    audioFileFailed,
    playLabel,
    hasRealAudio,
    toggleAudio,
    stopAudio,
    onAudioError,
  }
}
