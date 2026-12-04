<script setup lang="ts">
// 打卡统计（PRD 4.7）：连续学习天数 + 最近 12 周日历热力图。
// 完整日=完成计划 ≥80%；轻量日=轻量模式 5 卡或 5 分钟；休息日不中断连续统计。
// 每格悬停用 el-tooltip 展示日期与分类，替换原生 title 提示。
import { ElTooltip } from 'element-plus'
import type { CalendarCell } from '@/core/dayStats'

defineProps<{ grid: (CalendarCell | null)[][]; streak: number }>()

const LEGEND = [
  { label: '完整', className: 'bg-success' },
  { label: '轻量', className: 'bg-warn' },
  { label: '休息', className: 'bg-border' },
  { label: '未学', className: 'bg-surface-muted' },
] as const

const CLASSIFICATION_LABELS: Record<CalendarCell['classification'], string> = {
  complete: '完整学习',
  light: '轻量学习',
  rest: '休息日',
  idle: '未学习',
}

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

function cellTip(cell: CalendarCell | null): string {
  if (!cell) return ''
  return `${cell.date} · ${CLASSIFICATION_LABELS[cell.classification]}`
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
        <el-tooltip v-for="(cell, dayOfWeek) in column" :key="dayOfWeek" :content="cellTip(cell)" placement="top">
          <span class="block h-3 w-3 rounded-sm" :class="cellClass(cell)" />
        </el-tooltip>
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
