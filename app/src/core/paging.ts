// 分页切片（D45）：页码与每页条数在界面层透传，切片计算保持纯函数，便于单测。
// 页码从 1 开始；数据量变化导致当前页越界时，调用方用 clampPage 收回到最后一页。

/** 总页数：没有数据时算 1 页（界面显示空态而不是 0 页）。 */
export function pageCount(total: number, pageSize: number): number {
  if (!Number.isFinite(total) || total <= 0) return 1
  const size = Number.isFinite(pageSize) && pageSize > 0 ? Math.floor(pageSize) : 1
  return Math.ceil(total / size)
}

/** 把页码收敛到 [1, pageCount] 区间；非法输入按第 1 页处理。 */
export function clampPage(page: number, total: number, pageSize: number): number {
  if (!Number.isFinite(page)) return 1
  const last = pageCount(total, pageSize)
  return Math.min(last, Math.max(1, Math.floor(page)))
}

/** 取当前页的数据切片（不修改入参）。 */
export function slicePage<T>(items: readonly T[], page: number, pageSize: number): T[] {
  const size = Number.isFinite(pageSize) && pageSize > 0 ? Math.floor(pageSize) : 1
  const current = clampPage(page, items.length, size)
  const start = (current - 1) * size
  return items.slice(start, start + size)
}
