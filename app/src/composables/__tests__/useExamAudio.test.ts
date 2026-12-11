// 机考音轨回退测试：文件加载失败后不再静默，改为语音朗读并提示。
import { computed, effectScope, ref } from 'vue'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { ExamPart } from '@/models/exam'

type SpeechHandleStub = { pause: () => void; resume: () => void; stop: () => void }

const speakMock = vi.fn<() => SpeechHandleStub>(() => ({
  pause: () => undefined,
  resume: () => undefined,
  stop: () => undefined,
}))
const warnMock = vi.fn<(...args: unknown[]) => void>()

vi.mock('@/utils/speech', () => ({
  getSpeechStatus: () => ({ supported: true, englishVoice: true, voicesLoaded: true }),
  shouldWarnMissingEnglishVoice: () => false,
  speakEnglishWithControls: () => speakMock(),
}))
vi.mock('element-plus', () => ({ ElMessage: { warning: (...args: unknown[]) => warnMock(...args) } }))
vi.mock('@/services/libraryService', () => ({
  libraryService: { getResource: vi.fn<() => Promise<undefined>>(async () => undefined) },
}))

// composable 在测试中通过 effectScope 调用，没有组件实例；生命周期钩子在此仅做空注册。
vi.mock('vue', async (importOriginal) => {
  const actual = await importOriginal<typeof import('vue')>()
  return { ...actual, onBeforeUnmount: vi.fn<() => void>() }
})

import { useExamAudio } from '@/composables/useExamAudio'

function partWith(audio: ExamPart['audio']): ExamPart {
  return { id: 'p1', title: 'Part 1', instruction: 'Listen', audio, questions: [] }
}

describe('useExamAudio', () => {
  beforeEach(() => {
    speakMock.mockClear()
    warnMock.mockClear()
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  it('内置音频 404 后回退语音朗读并给出提示', async () => {
    const scope = effectScope(true)
    const part = ref<ExamPart | undefined>(partWith({ file: '/assets/exam/missing.mp3', transcript: 'hello world' }))
    const audio = scope.run(() => useExamAudio(computed(() => part.value)))!

    expect(audio.hasRealAudio.value).toBe(true)
    audio.onAudioError()
    expect(audio.hasRealAudio.value).toBe(false)
    audio.toggleAudio()
    expect(speakMock).toHaveBeenCalledTimes(1)
    expect(warnMock).toHaveBeenCalled()
    scope.stop()
  })

  it('无音频时直接朗读原文', () => {
    const scope = effectScope(true)
    const part = ref<ExamPart | undefined>(partWith({ transcript: 'hello world' }))
    const audio = scope.run(() => useExamAudio(computed(() => part.value)))!

    expect(audio.hasRealAudio.value).toBe(false)
    audio.toggleAudio()
    expect(speakMock).toHaveBeenCalledTimes(1)
    scope.stop()
  })
})
