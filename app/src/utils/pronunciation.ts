/*
 * 单词发音：优先播放本地 MP3（Word Atlas / CC BY 4.0），缺失或播放失败时回退浏览器 TTS。
 * 音频清单由 scripts/fetch-pronunciation.mjs 生成，运行时只读取本地资源，不联网。
 */
import manifest from '@/assets/pronunciation-manifest.json'

export type PronunciationAccent = 'uk' | 'us'

type PronunciationManifest = Record<string, Partial<Record<PronunciationAccent, string>>>

const files: PronunciationManifest = manifest

function normalise(lemma: string): string {
  return lemma.trim().toLowerCase()
}

export function pronunciationUrl(lemma: string, accent: PronunciationAccent): string | undefined {
  return files[normalise(lemma)]?.[accent]
}

export function hasLocalPronunciation(lemma: string, accent?: PronunciationAccent): boolean {
  const entry = files[normalise(lemma)]
  if (!entry) return false
  return accent ? Boolean(entry[accent]) : Boolean(entry.uk || entry.us)
}

async function playUrl(url: string): Promise<boolean> {
  if (typeof Audio === 'undefined') return false
  try {
    const audio = new Audio(url)
    await audio.play()
    return true
  } catch {
    return false
  }
}

/**
 * 播放单词发音：按首选口音播放，失败时尝试另一口音；两者都不可用时返回 false，
 * 由调用方决定是否回退 speakEnglish（浏览器语音合成）。
 */
export async function playWordPronunciation(
  lemma: string,
  accent: PronunciationAccent = 'uk',
): Promise<boolean> {
  const preferred: PronunciationAccent[] = accent === 'uk' ? ['uk', 'us'] : ['us', 'uk']
  for (const candidate of preferred) {
    const url = pronunciationUrl(lemma, candidate)
    if (url && (await playUrl(url))) return true
  }
  return false
}
