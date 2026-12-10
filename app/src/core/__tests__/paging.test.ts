// 分页纯函数的契约测试：页数、页码收敛与切片边界必须一致，越界与非法输入不得抛出。
import { describe, expect, it } from 'vitest'
import { clampPage, pageCount, slicePage } from '@/core/paging'

describe('pageCount', () => {
  it('整除与有余数分别向上取整；空数据按 1 页', () => {
    expect(pageCount(0, 20)).toBe(1)
    expect(pageCount(20, 20)).toBe(1)
    expect(pageCount(21, 20)).toBe(2)
    expect(pageCount(100, 20)).toBe(5)
  })

  it('非法每页条数按 1 处理，不返回 0 或负数', () => {
    expect(pageCount(5, 0)).toBe(5)
    expect(pageCount(5, -3)).toBe(5)
    expect(pageCount(-5, 20)).toBe(1)
  })
})

describe('clampPage', () => {
  it('页码收敛到有效区间', () => {
    expect(clampPage(0, 100, 20)).toBe(1)
    expect(clampPage(-2, 100, 20)).toBe(1)
    expect(clampPage(3, 100, 20)).toBe(3)
    expect(clampPage(99, 100, 20)).toBe(5)
    expect(clampPage(Number.NaN, 100, 20)).toBe(1)
  })
})

describe('slicePage', () => {
  const items = Array.from({ length: 45 }, (_, index) => index)

  it('首页与末页切片完整且不越界', () => {
    expect(slicePage(items, 1, 20)).toEqual(items.slice(0, 20))
    expect(slicePage(items, 3, 20)).toEqual(items.slice(40))
    expect(slicePage(items, 99, 20)).toEqual(items.slice(40))
  })

  it('空数据返回空数组；不修改入参', () => {
    const snapshot = [...items]
    expect(slicePage([], 1, 20)).toEqual([])
    slicePage(items, 2, 20)
    expect(items).toEqual(snapshot)
  })
})
