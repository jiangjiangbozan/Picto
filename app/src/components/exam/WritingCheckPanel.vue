<script setup lang="ts">
// @description 写作体检面板：把 core/writingCheck 的客观指标展示成可读的检查项。
// 需求背景：写作此前只有字数。这里只呈现可解释的统计（段落、句长、连接词、重复词、
// Task 1 overview / Task 2 立场句），不产出 band，也不调用任何模型。
import { computed } from 'vue'
import { ElTag } from 'element-plus'
import { analyzeWriting } from '@/core/writingCheck'
import type { WritingCheckStatus } from '@/core/writingCheck'

const props = defineProps<{
  text: string
  taskIndex: 1 | 2
  minWords?: number
}>()

const STATUS_TYPES: Record<WritingCheckStatus, 'success' | 'warning' | 'info'> = {
  good: 'success',
  warn: 'warning',
  info: 'info',
}

const report = computed(() => analyzeWriting(props.text, props.taskIndex, props.minWords))
</script>

<template>
  <div class="mt-3 rounded-control border border-border bg-surface-muted px-3 py-3">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <p class="text-xs font-semibold text-text">写作体检（客观统计，不是分数）</p>
      <ElTag size="small" type="info">{{ report.words }} 词 · {{ report.paragraphs }} 段 · {{ report.sentences }} 句</ElTag>
    </div>
    <dl class="mt-2 grid gap-1.5 sm:grid-cols-2">
      <div v-for="item in report.items" :key="item.key" class="flex items-start gap-2 text-xs">
        <ElTag size="small" :type="STATUS_TYPES[item.status]" class="shrink-0">{{ item.label }}</ElTag>
        <span class="text-text">{{ item.value }}</span>
        <span class="text-muted">· {{ item.hint }}</span>
      </div>
    </dl>
  </div>
</template>
