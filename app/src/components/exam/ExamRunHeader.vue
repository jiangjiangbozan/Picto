<script setup lang="ts">
// 机考作答页顶部状态栏：标题、整场模式提示、当前分项倒计时。
// 从 ExamRunView 拆出，倒计时/紧急态仍由父组件计算，本组件只负责呈现与返回事件。
import { ElButton } from 'element-plus'

defineProps<{
  title: string
  copyright: string
  fullMode: boolean
  moduleLabel: string
  timeText: string
  timeUrgent: boolean
}>()

defineEmits<{ back: [] }>()
</script>

<template>
  <div class="flex flex-wrap items-center justify-between gap-3 rounded-card border border-border bg-surface p-4 shadow-card">
    <div class="min-w-0">
      <ElButton text size="small" @click="$emit('back')">返回套题列表</ElButton>
      <h1 class="truncate text-lg font-semibold text-text">{{ title }}</h1>
      <p v-if="copyright" class="mt-1 truncate text-xs text-muted">{{ copyright }}</p>
      <p v-if="fullMode" class="mt-1 text-xs text-warn">
        整场模式：听力 → 阅读 → 写作 → 口语单向进行，计时连续；离开页面即按当前进度交卷。
      </p>
    </div>
    <div
      class="flex flex-col items-end rounded-control px-4 py-2"
      :class="timeUrgent ? 'bg-danger-soft' : 'bg-surface-muted'"
    >
      <p class="text-xs" :class="timeUrgent ? 'text-danger' : 'text-muted'">
        {{ moduleLabel }} 剩余时间
      </p>
      <p class="font-mono text-2xl font-bold tabular-nums" :class="timeUrgent ? 'text-danger' : 'text-text'">
        {{ timeText }}
      </p>
    </div>
  </div>
</template>
