// 虚拟列表组合式函数（D44）：把 core/virtualList 的区间计算接到一个固定高度的滚动容器上。
// 只渲染可视区域（含预留行）内的行，其余用总高度占位 + 位移补齐，DOM 规模与数据量无关。
import { computed, onBeforeUnmount, ref, shallowRef, toValue, watch, type MaybeRefOrGetter } from 'vue'
import { buildOffsets, computeRange, findStartIndex, type VirtualRow } from '@/core/virtualList'

export interface VirtualListOptions {
  /** 视口外额外渲染的行数（上下各一份），减少快速滚动时的空白。 */
  overscan?: number
}

export function useVirtualList<T extends VirtualRow>(rows: MaybeRefOrGetter<T[]>, options: VirtualListOptions = {}) {
  const overscan = options.overscan ?? 8
  /** 绑定到滚动容器（模板里用同名 ref）。 */
  const containerRef = shallowRef<HTMLElement | null>(null)
  const scrollTop = ref(0)
  const viewportHeight = ref(0)

  const offsets = computed(() => buildOffsets(toValue(rows).map((row) => row.height)))
  const range = computed(() => computeRange(offsets.value, scrollTop.value, viewportHeight.value, overscan))
  /** 视口顶部所在的真实行（不含预留行），用于「当前所在分组」这类指示。 */
  const firstVisibleIndex = computed(() => findStartIndex(offsets.value, scrollTop.value))
  const visibleRows = computed(() => toValue(rows).slice(range.value.start, range.value.end))
  const totalHeight = computed(() => offsets.value[offsets.value.length - 1] ?? 0)
  /** 首个渲染行到内容顶部的距离，用位移补齐未渲染的上方行。 */
  const topPadding = computed(() => offsets.value[range.value.start] ?? 0)

  function onScroll(event: Event): void {
    scrollTop.value = (event.currentTarget as HTMLElement | null)?.scrollTop ?? 0
  }

  function scrollToOffset(top: number): void {
    containerRef.value?.scrollTo({ top })
  }

  function scrollToKey(key: string): void {
    const index = toValue(rows).findIndex((row) => row.key === key)
    if (index >= 0) scrollToOffset(offsets.value[index] ?? 0)
  }

  /** 回到顶部（切换数据源时调用，避免停留在新列表的中段）。 */
  function scrollToTop(): void {
    scrollTop.value = 0
    scrollToOffset(0)
  }

  // 容器可能因 v-if 延后出现：以 ref 变化为准挂载尺寸监听，而不是组件 onMounted。
  let observer: ResizeObserver | null = null
  watch(
    containerRef,
    (element) => {
      observer?.disconnect()
      observer = null
      if (!element) return
      viewportHeight.value = element.clientHeight
      scrollTop.value = element.scrollTop
      if (typeof ResizeObserver === 'undefined') return
      observer = new ResizeObserver((entries) => {
        const entry = entries[entries.length - 1]
        if (entry) viewportHeight.value = entry.contentRect.height
      })
      observer.observe(element)
    },
    { flush: 'post' },
  )

  onBeforeUnmount(() => {
    observer?.disconnect()
    observer = null
  })

  return {
    containerRef,
    range,
    firstVisibleIndex,
    visibleRows,
    totalHeight,
    topPadding,
    onScroll,
    scrollToKey,
    scrollToTop,
  }
}
