<script setup lang="ts">
// 打卡统计（PRD 4.7）：连续学习天数 + 最近 12 周日历热力图。
// 完整日=完成计划 ≥80%；轻量日=轻量模式 5 卡或 5 分钟；休息日不中断连续统计。
import type { CalendarCell } from '@/core/dayStats'

defineProps<{ grid: (CalendarCell | null)[][]; streak: number }>()

const LEGEND = [
  { label: '完整', className: 'bg-success' },
  { label: '轻量', className: 'bg-warn' },
  { label: '休息', className: 'bg-border' },
  { label: '未学', className: 'bg-surface-muted' },
] as const

function cellClass(cell: CalendarCell | null): string {
  if (!cell) return 'bg-transparent'
  switch (cell.classification) {
    case 'complete':
      return 'bg-success'
    case 'light':
      return 'bg-warn'
    case 'rest':
      return 'bg-border'
    default:
      return 'bg-surface-muted'
  }
}
</script>

<template>
  <section class="rounded-2xl border border-border bg-surface p-5">
    <h2 class="mb-1 text-base font-semibold">打卡统计</h2>
    <p class="mb-4 text-sm text-muted">
      已连续学习 <strong class="text-text">{{ streak }}</strong> 天
    </p>
    <div class="flex gap-1 overflow-x-auto pb-1">
      <div v-for="(column, week) in grid" :key="week" class="flex flex-col gap-1">
        <div
          v-for="(cell, dayOfWeek) in column"
          :key="dayOfWeek"
          class="h-3 w-3 rounded-sm"
          :class="cellClass(cell)"
          :title="cell ? `${cell.date} · ${cell.classification}` : ''"
        />
      </div>
    </div>
    <div class="mt-3 flex flex-wrap gap-4 text-xs text-muted">
      <span v-for="item in LEGEND" :key="item.label" class="flex items-center gap-1.5">
        <span class="inline-block h-3 w-3 rounded-sm" :class="item.className" />
        {{ item.label }}
      </span>
    </div>
  </section>
</template>
