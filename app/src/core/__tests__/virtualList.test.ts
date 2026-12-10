// 虚拟滚动区间计算的契约测试：偏移前缀和、首行定位、可视区间必须完整覆盖视口且不越界。
import { describe, expect, it } from 'vitest'
import { buildOffsets, computeRange, findStartIndex } from '@/core/virtualList'

/** 确定性伪随机序列：保证每次运行的行高一致，不依赖 Math.random。 */
function seededHeights(count: number, seed: number): number[] {
  let state = seed
  const heights: number[] = []
  for (let index = 0; index < count; index += 1) {
    state = (state * 1103515245 + 12345) % 2147483648
    heights.push(30 + (state % 50))
  }
  return heights
}

describe('buildOffsets', () => {
  it('前缀和：每一项等于之前所有行高之和，末项为内容总高度', () => {
    expect(buildOffsets([40, 44, 40])).toEqual([0, 40, 84, 124])
  })

  it('空列表只有起点 0；非法高度按 0 计', () => {
    expect(buildOffsets([])).toEqual([0])
    expect(buildOffsets([40, -5, Number.NaN, 40])).toEqual([0, 40, 40, 40, 80])
  })
})

describe('findStartIndex', () => {
  const offsets = buildOffsets([40, 44, 40])

  it('行内任意位置都定位到该行；正好落在边界时定位到下一行', () => {
    expect(findStartIndex(offsets, 0)).toBe(0)
    expect(findStartIndex(offsets, 39)).toBe(0)
    expect(findStartIndex(offsets, 40)).toBe(1)
    expect(findStartIndex(offsets, 83)).toBe(1)
    expect(findStartIndex(offsets, 84)).toBe(2)
  })

  it('滚动到内容末尾及以外时返回行数；负数按 0 处理', () => {
    expect(findStartIndex(offsets, 123)).toBe(2)
    expect(findStartIndex(offsets, 124)).toBe(3)
    expect(findStartIndex(offsets, 9999)).toBe(3)
    expect(findStartIndex(offsets, -10)).toBe(0)
    expect(findStartIndex(buildOffsets([]), 0)).toBe(0)
  })
})

describe('computeRange', () => {
  const offsets = buildOffsets([40, 44, 40])

  it('区间完整覆盖视口：首行顶部不高于视口顶，末行底部不低于视口底', () => {
    expect(computeRange(offsets, 0, 100)).toEqual({ start: 0, end: 3 })
    expect(computeRange(offsets, 84, 40)).toEqual({ start: 2, end: 3 })
    expect(computeRange(offsets, 84, 1000)).toEqual({ start: 2, end: 3 })
  })

  it('overscan 向上下各扩展指定行数，但不越过 0 与总行数', () => {
    expect(computeRange(offsets, 84, 40, 1)).toEqual({ start: 1, end: 3 })
    expect(computeRange(offsets, 0, 40, 5)).toEqual({ start: 0, end: 3 })
    expect(computeRange(offsets, 0, 100, -1)).toEqual({ start: 0, end: 3 })
  })

  it('空列表返回空区间', () => {
    expect(computeRange(buildOffsets([]), 0, 300)).toEqual({ start: 0, end: 0 })
  })

  it('随机行高下，区间内的行始终完整覆盖视口', () => {
    const heights = seededHeights(4000, 7)
    const randomOffsets = buildOffsets(heights)
    const total = randomOffsets[randomOffsets.length - 1]!
    for (let position = 0; position <= total - 320; position += 37) {
      const { start, end } = computeRange(randomOffsets, position, 320)
      expect(start).toBeGreaterThanOrEqual(0)
      expect(end).toBeLessThanOrEqual(heights.length)
      expect(start).toBeLessThan(end)
      expect(randomOffsets[start]!).toBeLessThanOrEqual(position)
      expect(randomOffsets[end]!).toBeGreaterThanOrEqual(position + 320)
    }
  })
})
