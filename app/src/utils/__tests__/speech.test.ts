// 发音工具测试：mock speechSynthesis 验证队列播放（cancel 只一次）与降级行为。
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { speakEnglish, speakEnglishSequence } from '../speech'

interface UtteranceStub {
  text: string
  lang: string
  rate: number
  voice: unknown
  onend: (() => void) | null
  onerror: (() => void) | null
}

let cancelCalls: number
let spoken: UtteranceStub[]

function installSpeechSupport(): void {
  cancelCalls = 0
  spoken = []
  class UtteranceStubImpl implements UtteranceStub {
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
  vi.stubGlobal('SpeechSynthesisUtterance', UtteranceStubImpl)
  vi.stubGlobal('speechSynthesis', {
    cancel: () => {
      cancelCalls += 1
      spoken = []
    },
    speak: (utterance: UtteranceStub) => {
      spoken.push(utterance)
    },
    getVoices: () => [
      { lang: 'en-GB', name: 'test-uk' },
      { lang: 'zh-CN', name: 'test-zh' },
    ],
    onvoiceschanged: null,
  })
}

beforeEach(() => {
  installSpeechSupport()
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('speakEnglishSequence', () => {
  it('多段文本只 cancel 一次并按序 speak（修复互相吞音）', () => {
    speakEnglishSequence(['one', 'two', 'three'])
    expect(cancelCalls).toBe(1)
    expect(spoken.map((item) => item.text)).toEqual(['one', 'two', 'three'])
  })

  it('单段文本行为与 speakEnglish 一致', () => {
    speakEnglishSequence(['hello'])
    expect(cancelCalls).toBe(1)
    expect(spoken).toHaveLength(1)
    expect(spoken[0]!.lang).toBe('en-GB')
    expect(spoken[0]!.voice).toMatchObject({ name: 'test-uk' })
  })

  it('rate 限制在合法区间', () => {
    speakEnglishSequence(['slow'], 0.05)
    expect(spoken[0]!.rate).toBe(0.1)
    speakEnglishSequence(['fast'], 99)
    expect(spoken[0]!.rate).toBe(10)
  })

  it('空列表只 cancel 不 speak', () => {
    speakEnglishSequence([])
    expect(cancelCalls).toBe(1)
    expect(spoken).toHaveLength(0)
  })

  it('本地英文音色优先于在线音色（断网也能发声）', () => {
    vi.stubGlobal('speechSynthesis', {
      cancel: () => {
        cancelCalls += 1
        spoken = []
      },
      speak: (utterance: UtteranceStub) => {
        spoken.push(utterance)
      },
      getVoices: () => [
        { lang: 'en-GB', name: 'Google UK English Female', localService: false },
        { lang: 'en-US', name: 'Microsoft Zira', localService: true },
      ],
      onvoiceschanged: null,
    })
    speakEnglishSequence(['hello'])
    expect(spoken[0]!.voice).toMatchObject({ name: 'Microsoft Zira' })
    expect(spoken[0]!.lang).toBe('en-US')
  })
})

describe('speakEnglish', () => {
  it('单段委托给队列播放', () => {
    speakEnglish('abandon')
    expect(cancelCalls).toBe(1)
    expect(spoken).toHaveLength(1)
    expect(spoken[0]!.text).toBe('abandon')
  })
})

describe('不支持 speechSynthesis 的环境', () => {
  it('静默降级不抛错', () => {
    // 必须删除属性本身：stub 为 undefined 会让 `in` 检查仍为 true。
    Reflect.deleteProperty(window as unknown as Record<string, unknown>, 'speechSynthesis')
    expect(() => speakEnglish('word')).not.toThrow()
    expect(() => speakEnglishSequence(['a', 'b'])).not.toThrow()
  })
})
