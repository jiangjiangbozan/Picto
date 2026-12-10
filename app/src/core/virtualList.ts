// 虚拟滚动的纯计算（D44）：由行高数组求偏移前缀和，再由滚动位置求需要渲染的行区间。
// 不依赖 DOM，便于单测；视图侧由 composables/useVirtualList 负责把结果落到容器上。

export interface VirtualRow {
  /** 行的唯一键，同时作为 v-for 的 key。 */
  key: string
  /** 行高（px）。固定行高是虚拟滚动定位的前提。 */
  height: number
}

export interface VirtualRange {
  /** 需要渲染的首行下标（含视口上方的预留行）。 */
  start: number
  /** 需要渲染的末行下标（不含；含视口下方的预留行）。 */
  end: number
}

/** 前缀和：offsets[i] 是第 i 行顶部的位置，offsets[n] 是内容总高度。非法高度按 0 处理。 */
export function buildOffsets(heights: readonly number[]): number[] {
  const offsets = Array.from({ length: heights.length + 1 }, () => 0)
  offsets[0] = 0
  for (let index = 0; index < heights.length; index += 1) {
    const height = heights[index]!
    offsets[index + 1] = offsets[index]! + (Number.isFinite(height) && height > 0 ? height : 0)
  }
  return offsets
}

/** 滚动位置 scrollTop 处的首行：底部仍在 scrollTop 下方的第一行；超出内容时返回行数。 */
export function findStartIndex(offsets: readonly number[], scrollTop: number): number {
  const count = offsets.length - 1
  if (count <= 0) return 0
  const position = Math.max(0, scrollTop)
  let low = 0
  let high = count
  while (low < high) {
    const middle = (low + high) >>> 1
    if (offsets[middle + 1]! <= position) low = middle + 1
    else high = middle
  }
  return low
}

/** 需要渲染的行区间 [start, end)：完整覆盖 [scrollTop, scrollTop + viewportHeight]，并在上下各预留 overscan 行。 */
export function computeRange(
  offsets: readonly number[],
  scrollTop: number,
  viewportHeight: number,
  overscan = 0,
): VirtualRange {
  const count = offsets.length - 1
  if (count <= 0) return { start: 0, end: 0 }
  const top = Math.max(0, scrollTop)
  const bottom = top + Math.max(0, viewportHeight)
  const first = findStartIndex(offsets, top)
  let end = first
  while (end < count && offsets[end]! < bottom) end += 1
  const extra = Math.max(0, overscan)
  return { start: Math.max(0, first - extra), end: Math.min(count, end + extra) }
}
