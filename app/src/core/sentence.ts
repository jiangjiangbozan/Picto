// 英文句子切分（纯函数）：写作检查与听力精听共用同一套切句口径。
// 需求背景：两处功能都要把连续英文切成可逐条处理的句子，口径不一致会导致
// 「同一段文字在写作检查里算 6 句、在精听里算 7 句」这种自相矛盾的展示。
// 切分只处理段落（换行）与句末标点（. ! ?），不做语法分析；缩写与小数点在
// 这里是已知误差源，采用「标点后必须跟空白或结尾才算句末」把误切降到可接受范围。

/** 听力原文里的说话人标签：MAN / WOMAN / NARRATOR / SPEAKER 1 等。 */
const SPEAKER_LABEL = /^\s*([A-Z][A-Z ]{1,20}?\d?)\s*[:：]\s*/

/** 句末标点 + 后随空白或结尾；用后视断言避免把 e.g. / 3.5 这类内部点当作句末。 */
const SENTENCE_BREAK = /(?<=[.!?])\s+/

/** 把一段文本按段落与句末标点切成句子，丢弃空白句。 */
export function splitSentences(text: string): string[] {
  return text
    .split(/\n+/)
    .flatMap((paragraph) => paragraph.split(SENTENCE_BREAK))
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length > 0)
}

export interface TranscriptSentence {
  /** 说话人标签（大写规范化后）；原文没有标签时为空。 */
  speaker?: string
  text: string
}

/**
 * 切分听力原文，并把行首说话人标签抽出来单独返回。
 * 精听逐句播放只需要正文，标签留作界面分组展示（同一说话人的连续句子合并成一段）。
 */
export function splitTranscriptSentences(raw: string): TranscriptSentence[] {
  const result: TranscriptSentence[] = []
  for (const line of raw.split(/\n+/)) {
    const trimmed = line.trim()
    if (trimmed.length === 0) continue
    const labelMatch = trimmed.match(SPEAKER_LABEL)
    const speaker = labelMatch?.[1]?.trim().toUpperCase()
    const body = labelMatch ? trimmed.slice(labelMatch[0].length) : trimmed
    for (const sentence of body.split(SENTENCE_BREAK)) {
      const text = sentence.trim()
      if (text.length === 0) continue
      result.push(speaker ? { speaker, text } : { text })
    }
  }
  return result
}
