// 本地发音测试：清单命中、口音回退与缺失词条交给 TTS 的判定。
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { hasLocalPronunciation, playWordPronunciation, pronunciationUrl } from '../pronunciation'

let played: string[]
let failFor: string[]

class AudioStub {
  constructor(public url: string) {}
  play(): Promise<void> {
    played.push(this.url)
    return failFor.includes(this.url) ? Promise.reject(new Error('play failed')) : Promise.resolve()
  }
}

beforeEach(() => {
  played = []
  failFor = []
  vi.stubGlobal('Audio', AudioStub)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('本地单词发音', () => {
  it('清单中词条的英美 URL 可直接查到', () => {
    expect(pronunciationUrl('abandon', 'uk')).toBe('/assets/audio/uk/abandon.mp3')
    expect(pronunciationUrl('ABANDON', 'us')).toBe('/assets/audio/us/abandon.mp3')
    expect(hasLocalPronunciation('pictograph')).toBe(false)
  })

  it('首选口音失败时自动尝试另一口音', async () => {
    failFor = ['/assets/audio/uk/abandon.mp3']
    await expect(playWordPronunciation('abandon')).resolves.toBe(true)
    expect(played).toEqual(['/assets/audio/uk/abandon.mp3', '/assets/audio/us/abandon.mp3'])
  })

  it('两种口音都失败或词条缺失时返回 false 以触发 TTS 兜底', async () => {
    failFor = ['/assets/audio/uk/abandon.mp3', '/assets/audio/us/abandon.mp3']
    await expect(playWordPronunciation('abandon')).resolves.toBe(false)
    await expect(playWordPronunciation('pictograph')).resolves.toBe(false)
    expect(played).toHaveLength(2)
  })

  it('只有通用英语录音的词，按 en 桶兜底播放', async () => {
    expect(pronunciationUrl('abbreviation', 'en')).toBe('/assets/audio/en/abbreviation.mp3')
    expect(hasLocalPronunciation('abbreviation')).toBe(true)
    await expect(playWordPronunciation('abbreviation', 'uk')).resolves.toBe(true)
    expect(played).toEqual(['/assets/audio/en/abbreviation.mp3'])
  })
})
