<script setup lang="ts">
// 未来 7 天负载预览（PRD 6.4）：确定到期来自已有卡片 dueAt；
// 新词产生的复习按“今日完成新词且均评 Good”的假设估算，展示为“预计”。
import { computed } from 'vue'
import { weekdayOfDate, type LoadProjectionItem } from '@/core/dayStats'

const props = defineProps<{ items: LoadProjectionItem[] }>()

const WEEKDAY_NAMES = ['周一', '周二', '周三', '周四', '周五', '周六', '周日']

const maxLoad = computed(() => {
  const max = Math.max(...props.items.map((item) => item.definiteDue + item.estimatedNewReviews), 1)
  return max
})

function barWidth(item: LoadProjectionItem): string {
  const total = item.definiteDue + item.estimatedNewReviews
  return `${Math.max(6, Math.round((total / maxLoad.value) * 100))}%`
}
</script>

<template>
  <section class="rounded-2xl border border-border bg-surface p-5">
    <h2 class="mb-1 text-base font-semibold">未来 7 天负载</h2>
    <p class="mb-4 text-sm text-muted">确定值来自已有卡片；新词复习按“完成新词且评 Good”估算。</p>
    <ul class="space-y-2">
      <li v-for="item in items" :key="item.date" class="flex items-center gap-3 text-sm">
        <span class="w-10 shrink-0 text-muted">{{ WEEKDAY_NAMES[weekdayOfDate(item.date)] }}</span>
        <div class="flex-1">
          <div
            class="flex h-6 items-center rounded bg-surface-muted px-2 text-xs text-text"
            :style="{ width: barWidth(item) }"
          >
            {{ item.definiteDue }}
          </div>
        </div>
        <span class="w-24 shrink-0 text-right">
          <span v-if="item.estimatedNewReviews" class="text-warn">预计 +{{ item.estimatedNewReviews }}</span>
          <span v-else class="text-muted">—</span>
        </span>
      </li>
    </ul>
  </section>
</template>
