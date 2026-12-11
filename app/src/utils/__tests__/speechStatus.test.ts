// 语音就绪状态测试：voices 异步加载时延迟朗读，并向上层暴露诊断状态。
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

interface ListenerMap {
  voiceschanged?: () => void
}

type SpeechModule = typeof import('../speech')

let speech: SpeechModule
let listeners: ListenerMap
let spoken: string[]
let voices: Array<{ lang: string; name: string }>

class UtteranceStub {
  text: string
  lang = ''
  rate = 1
  voice: unknown = null
  onend: (() => void) | null = null
  onerror: (() => void) | null = null
  constructor(text: string) {
    this.text = text
  }
}

beforeEach(async () => {
  vi.resetModules()
  vi.useFakeTimers()
  speech = await import('../speech')
  listeners = {}
  spoken = []
  voices = []
  vi.stubGlobal('SpeechSynthesisUtterance', UtteranceStub)
  vi.stubGlobal('window', {
    speechSynthesis: {
      cancel: () => undefined,
      speak: (utterance: UtteranceStub) => spoken.push(utterance.text),
      getVoices: () => voices,
      addEventListener: (name: string, listener: () => void) => {
        if (name === 'voiceschanged') listeners.voiceschanged = listener
      },
      removeEventListener: (name: string) => {
        if (name === 'voiceschanged') delete listeners.voiceschanged
      },
    },
  })
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('语音合成状态', () => {
  it('语音列表未就绪时延迟朗读，ready 后立即朗读', () => {
    speech.speakEnglish('abandon')
    expect(spoken).toEqual([])
    expect(speech.getSpeechStatus().voicesLoaded).toBe(false)

    voices = [{ lang: 'en-GB', name: 'uk' }]
    listeners.voiceschanged?.()
    expect(spoken).toEqual(['abandon'])
    expect(speech.getSpeechStatus().englishVoice).toBe(true)
  })

  it('无 voiceschanged 事件时按超时兜底朗读', () => {
    const synthesis = (window as unknown as { speechSynthesis: object }).speechSynthesis
    Object.assign(synthesis, {
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    })
    speech.speakEnglish('word')
    expect(spoken).toEqual([])
    vi.advanceTimersByTime(400)
    expect(spoken).toEqual(['word'])
    expect(speech.getSpeechStatus().voicesProbed).toBe(true)
    expect(speech.getSpeechStatus().voicesLoaded).toBe(false)
  })

  it('预热后暴露枚举完成状态，便于界面提示无英文语音', () => {
    speech.warmupSpeechVoices()
    expect(speech.getSpeechStatus().voicesProbed).toBe(false)
    vi.advanceTimersByTime(1000)
    expect(speech.getSpeechStatus().voicesProbed).toBe(true)
    expect(speech.getSpeechStatus().voicesLoaded).toBe(false)
    expect(speech.getSpeechStatus().englishVoice).toBe(false)
  })
})
