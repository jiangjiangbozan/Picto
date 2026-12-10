// 切句纯函数测试：英文句末判定与精听说话人归并。
import { describe, expect, it } from 'vitest'
import { splitSentences, splitTranscriptSentences } from '@/core/sentence'

describe('splitSentences', () => {
  it('只在标点后跟空白时断句，不把小数点当句末', () => {
    const sentences = splitSentences('The figure was 3.5 million. It rose again! Did it?')
    expect(sentences).toEqual(['The figure was 3.5 million.', 'It rose again!', 'Did it?'])
  })
})

describe('splitTranscriptSentences', () => {
  it('精听切句会抽出行首说话人，并对同一行后续句子沿用该说话人', () => {
    const result = splitTranscriptSentences('MAN: Good morning. Can I help you?\nWOMAN: Yes, please.')
    expect(result).toEqual([
      { speaker: 'MAN', text: 'Good morning.' },
      { speaker: 'MAN', text: 'Can I help you?' },
      { speaker: 'WOMAN', text: 'Yes, please.' },
    ])
  })
})
