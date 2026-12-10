// 词级 / 句级 diff（纯函数）：LCS（最长公共子序列）算法，输出 same/added/removed 片段。
// 用途：写作多稿对比——初稿 vs 最新稿，删改处一眼可见；句级只用于“先看段落结构”的粗对比。
// 规模约束：DP 表为 old×new 两维，500×500 约 25 万格，内存可接受；
// 超过 token limit 的文本先截断（写作通常 150–400 词，正常远达不到）。
export interface DiffSegment {
  type: 'same' | 'added' | 'removed'
  text: string
}

export const DIFF_TOKEN_LIMIT = 500
export const DIFF_SENTENCE_LIMIT = 200

function tokenize(text: string): string[] {
  return text.split(/\s+/).filter((token) => token.length > 0)
}

/** 句子切分：保留句末标点，按空白连接；不追求完美 NLP，只服务于写作粗对比。 */
function splitSentences(text: string): string[] {
  return (text.replace(/\s+/g, ' ').trim().match(/[^.!?]+[.!?]+(?=\s|$)|[^.!?]+$/g) ?? [])
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length > 0)
}

/** 合并相邻同类型片段并以分隔符连接，输出可读的渲染序列。 */
function merge(segments: DiffSegment[], separator: string): DiffSegment[] {
  const merged: DiffSegment[] = []
  for (const segment of segments) {
    const last = merged[merged.length - 1]
    if (last && last.type === segment.type) {
      last.text = `${last.text}${separator}${segment.text}`
    } else {
      merged.push({ ...segment })
    }
  }
  return merged
}

/** 通用 LCS diff：输入已切好的 token 序列，返回 same/added/removed。 */
function diffTokens(oldTokens: string[], newTokens: string[], separator: string): DiffSegment[] {
  if (oldTokens.length === 0 && newTokens.length === 0) return []
  if (oldTokens.length === 0) return [{ type: 'added', text: newTokens.join(separator) }]
  if (newTokens.length === 0) return [{ type: 'removed', text: oldTokens.join(separator) }]

  // dp[i][j] = old[i..] 与 new[j..] 的 LCS 长度。
  const dp: number[][] = Array.from({ length: oldTokens.length + 1 }, () => Array.from({ length: newTokens.length + 1 }, () => 0))
  for (let i = oldTokens.length - 1; i >= 0; i -= 1) {
    const oldToken = oldTokens[i]
    const dpRow = dp[i]
    if (oldToken === undefined || dpRow === undefined) continue
    for (let j = newTokens.length - 1; j >= 0; j -= 1) {
      const newToken = newTokens[j]
      if (newToken === undefined) continue
      dpRow[j] = oldToken === newToken ? (dp[i + 1]?.[j + 1] ?? 0) + 1 : Math.max(dp[i + 1]?.[j] ?? 0, dpRow[j + 1] ?? 0)
    }
  }

  const raw: DiffSegment[] = []
  let i = 0
  let j = 0
  while (i < oldTokens.length && j < newTokens.length) {
    if (oldTokens[i] === newTokens[j]) {
      raw.push({ type: 'same', text: oldTokens[i] ?? '' })
      i += 1
      j += 1
    } else if ((dp[i + 1]?.[j] ?? 0) >= (dp[i]?.[j + 1] ?? 0)) {
      raw.push({ type: 'removed', text: oldTokens[i] ?? '' })
      i += 1
    } else {
      raw.push({ type: 'added', text: newTokens[j] ?? '' })
      j += 1
    }
  }
  for (; i < oldTokens.length; i += 1) raw.push({ type: 'removed', text: oldTokens[i] ?? '' })
  for (; j < newTokens.length; j += 1) raw.push({ type: 'added', text: newTokens[j] ?? '' })
  return merge(raw, separator)
}

/** 词级对比：以空白切词，适合逐句看措辞变化。 */
export function diffWords(oldText: string, newText: string): DiffSegment[] {
  return diffTokens(
    tokenize(oldText).slice(0, DIFF_TOKEN_LIMIT),
    tokenize(newText).slice(0, DIFF_TOKEN_LIMIT),
    ' ',
  )
}

/** 句级对比：以句末标点切句，适合先看段落增删；不做语义相似度判断。 */
export function diffSentences(oldText: string, newText: string): DiffSegment[] {
  return diffTokens(
    splitSentences(oldText).slice(0, DIFF_SENTENCE_LIMIT),
    splitSentences(newText).slice(0, DIFF_SENTENCE_LIMIT),
    ' ',
  )
}
