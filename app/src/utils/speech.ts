// 发音工具：依赖浏览器内置 speechSynthesis，MVP 仅用于单词朗读（PRD 6.1 的发音按钮）。
// TTS 听写是 V1 功能，不在此实现；不支持的浏览器静默降级为无发音按钮行为（调用无副作用）。
const VOICE_LANG_PREFERENCE = ['en-GB', 'en-US']

export function speakEnglish(text: string): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return
  window.speechSynthesis.cancel()
  const utterance = new SpeechSynthesisUtterance(text)
  utterance.lang = 'en-GB'
  utterance.rate = 0.9
  const voice = pickEnglishVoice()
  if (voice) utterance.voice = voice
  window.speechSynthesis.speak(utterance)
}

/** 优先英音、其次美音；浏览器语音包可能异步加载，取不到时回退默认引擎。 */
function pickEnglishVoice(): SpeechSynthesisVoice | undefined {
  const voices = window.speechSynthesis.getVoices()
  for (const lang of VOICE_LANG_PREFERENCE) {
    const matched = voices.find((voice) => voice.lang.startsWith(lang))
    if (matched) return matched
  }
  return voices.find((voice) => voice.lang.startsWith('en'))
}
