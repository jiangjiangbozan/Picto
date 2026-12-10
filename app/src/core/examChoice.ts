// 选项文本的拆分：把 “A …”“A. …”“ii …” 这类自带字母/罗马数字前缀的选项
// 拆成「键」与「正文」，让作答值统一存键（字母），判分只比较字母。
// 之所以单独抽成纯函数：前缀识别曾经把正文首字母一起吃掉（“A. Paragraph A” 显示成 “aragraph A”），
// 抽出来才能用单测把这条边界固定住。

export interface ChoiceItem {
  /** 作答值，也是选项圆点里显示的字母。 */
  key: string
  /** 选项正文，不含前缀。 */
  text: string
}

/** 前缀只吃到空白为止：字母 + 可选句点/右括号 + 一段空白，后面不能紧跟正文。 */
const LABELLED_OPTION = /^([A-Z]|[ivx]{1,4})[.)]?\s+/u

/**
 * 把选项数组拆成键值对。
 * 全部选项都带前缀时才按前缀取键（匹配题常见写法），否则回退成 A、B、C 顺序编号（纯文本单选）。
 */
export function buildChoices(source: string[]): ChoiceItem[] {
  const labelled = source.length > 0 && source.every((option) => LABELLED_OPTION.test(option.trim()))
  return source.map((option, index) => {
    if (!labelled) return { key: String.fromCharCode(65 + index), text: option }
    const matched = LABELLED_OPTION.exec(option.trim())
    const key = matched?.[1] ?? String.fromCharCode(65 + index)
    const text = option.trim().slice(matched?.[0].length ?? 0).trim()
    return { key, text }
  })
}
