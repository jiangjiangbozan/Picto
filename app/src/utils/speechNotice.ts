/**
 * 发音兜底提示：本地音频播放失败 → TTS 之前的统一告警。
 * 节流 8 秒，避免连续点读时刷屏；页面不必各自实现。
 */
import { ElMessage } from 'element-plus'
import { getSpeechStatus, shouldWarnMissingEnglishVoice } from './speech'

let lastWarnedAt = 0

export function warnSpeechFallback(): void {
  const now = Date.now()
  if (now - lastWarnedAt < 8000) return
  const status = getSpeechStatus()
  if (!status.supported) {
    lastWarnedAt = now
    ElMessage.warning('当前浏览器不支持语音合成，发音不可用。')
    return
  }
  if (shouldWarnMissingEnglishVoice()) {
    lastWarnedAt = now
    ElMessage.warning('未检测到英文语音包，发音可能无声；请在系统或浏览器中添加英文语音。')
  }
}
