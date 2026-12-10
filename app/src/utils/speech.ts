/*
 * 浏览器语音合成（TTS）封装。应用没有内置音频文件，所有发音都依赖系统语音包。
 * 关键点：
 * 1. voices 异步加载，首次 getVoices() 常为空，需预热并等待就绪后再朗读；
 * 2. utterance 需模块级保活，避免 Chrome GC 导致中途静音（crbug 620655）；
 * 3. 多段文本只 cancel 一次，由原生队列衔接，避免互相吞音；
 * 4. 不支持或没有英文语音时向上层暴露状态，由界面给出明确提示，不再静默无声。
 */
const VOICE_LANG_PREFERENCE = ['en-GB', 'en-US']
const VOICE_WAIT_MS = 400
const VOICE_PROBE_MS = 1000

/** 当前正在播放的 utterance 引用（防 GC 静音）。 */
let activeUtterances: SpeechSynthesisUtterance[] = []
/** 浏览器是否已完成语音列表枚举（不等于一定有英文语音）。 */
let voicesLoaded = false

export interface SpeechStatus {
  /** 浏览器是否支持语音合成与 Utterance 构造器。 */
  supported: boolean
  /** 是否检测到英文语音包。 */
  englishVoice: boolean
  /** 语音列表是否已枚举完成（未完成前不宜判定为无声）。 */
  voicesLoaded: boolean
}

function synthesisAvailable(): boolean {
  return (
    typeof window !== 'undefined' &&
    'speechSynthesis' in window &&
    typeof SpeechSynthesisUtterance !== 'undefined'
  )
}

export function getSpeechStatus(): SpeechStatus {
  const supported = synthesisAvailable()
  return {
    supported,
    englishVoice: supported && pickEnglishVoice() !== undefined,
    voicesLoaded: voicesLoaded || (supported && pickEnglishVoice() !== undefined),
  }
}

export function speakEnglish(text: string, rate = 0.9): void {
  speakEnglishSequence([text], rate)
}

/** 多段文本按序朗读：等语音就绪后只 cancel 一次并逐段 speak。 */
export function speakEnglishSequence(texts: string[], rate = 0.9): void {
  if (!synthesisAvailable()) return
  withVoicesReady(() => {
    const synthesis = window.speechSynthesis
    synthesis.cancel()
    const utterances: SpeechSynthesisUtterance[] = []
    for (const text of texts) {
      const utterance = buildUtterance(text, rate)
      if (utterance) utterances.push(utterance)
    }
    activeUtterances = utterances
    for (const utterance of activeUtterances) synthesis.speak(utterance)
    // 队列播完后清掉保活引用，避免长期持有。
    const last = utterances[utterances.length - 1]
    if (last) {
      last.onend = () => {
        activeUtterances = []
      }
      last.onerror = () => {
        activeUtterances = []
      }
    }
  })
}

/** 播放控制句柄：pause 暂停、resume 继续、stop 停止并丢弃。 */
export interface SpeechHandle {
  pause: () => void
  resume: () => void
  stop: () => void
}

/**
 * 可控朗读：无真实音频时用朗读脚本模拟机考听力播放。
 * onEnd 在正常读完或被停止时都会触发一次，便于界面复位。
 */
export function speakEnglishWithControls(text: string, rate: number, onEnd: () => void): SpeechHandle | null {
  if (!synthesisAvailable()) return null
  const synthesis = window.speechSynthesis
  synthesis.cancel()
  const utterance = buildUtterance(text, rate)
  if (!utterance) return null
  activeUtterances = [utterance]
  const active = activeUtterances[0]!
  active.onend = () => {
    activeUtterances = []
    onEnd()
  }
  active.onerror = () => {
    activeUtterances = []
    onEnd()
  }
  synthesis.speak(active)
  return {
    pause: () => synthesis.pause(),
    resume: () => synthesis.resume(),
    stop: () => {
      active.onend = null
      active.onerror = null
      synthesis.cancel()
      activeUtterances = []
      onEnd()
    },
  }
}

/** 应用挂载时预热语音列表：首次 getVoices() 常为空，需等 voiceschanged。 */
export function warmupSpeechVoices(): void {
  if (!synthesisAvailable()) return
  const synthesis = window.speechSynthesis
  const markLoaded = () => {
    voicesLoaded = true
    synthesis.getVoices()
  }
  synthesis.getVoices()
  synthesis.addEventListener?.('voiceschanged', markLoaded)
  setTimeout(markLoaded, VOICE_PROBE_MS)
}

/** 是否检测到英文语音（诊断提示用）。 */
export function hasEnglishVoice(): boolean {
  return getSpeechStatus().englishVoice
}

/** 语音未就绪时短暂等待；超时后照常朗读，由默认引擎兜底。 */
function withVoicesReady(action: () => void): void {
  const synthesis = window.speechSynthesis
  if (voicesLoaded || pickEnglishVoice()) {
    action()
    return
  }
  let done = false
  const run = () => {
    if (done) return
    done = true
    voicesLoaded = true
    synthesis.removeEventListener?.('voiceschanged', run)
    action()
  }
  synthesis.addEventListener?.('voiceschanged', run)
  setTimeout(run, VOICE_WAIT_MS)
}

function buildUtterance(text: string, rate: number): SpeechSynthesisUtterance | null {
  if (!synthesisAvailable()) return null
  try {
    const utterance = new SpeechSynthesisUtterance(text)
    utterance.lang = 'en-GB'
    utterance.rate = Math.max(0.1, Math.min(10, rate))
    const voice = pickEnglishVoice()
    if (voice) utterance.voice = voice
    return utterance
  } catch {
    return null
  }
}

/** 优先英音、其次美音；浏览器语音包可能异步加载，取不到时回退默认引擎。 */
function pickEnglishVoice(): SpeechSynthesisVoice | undefined {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return undefined
  const voices = window.speechSynthesis.getVoices()
  for (const lang of VOICE_LANG_PREFERENCE) {
    const matched = voices.find((voice) => voice.lang.startsWith(lang))
    if (matched) return matched
  }
  return voices.find((voice) => voice.lang.startsWith('en'))
}
