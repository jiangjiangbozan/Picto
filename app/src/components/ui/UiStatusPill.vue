<script setup lang="ts">
/**
 * @description 状态徽标原语：成功/警告/危险/信息/中性五档，颜色一律走语义变量。
 */
import { computed } from 'vue'

type PillTone = 'neutral' | 'success' | 'warn' | 'danger' | 'info'

const props = withDefaults(
  defineProps<{
    label: string
    tone?: PillTone
  }>(),
  { tone: 'neutral' },
)

const TONE_CLASSES: Record<PillTone, string> = {
  neutral: 'bg-surface-muted text-muted',
  success: 'bg-primary-soft text-primary',
  warn: 'bg-warn-soft text-warn',
  danger: 'bg-danger-soft text-danger',
  info: 'bg-info-soft text-info',
}

const toneClass = computed(() => TONE_CLASSES[props.tone])
</script>

<template>
  <span
    class="inline-flex items-center gap-1.5 rounded-pill px-2.5 py-0.5 text-xs font-medium"
    :class="toneClass"
  >
    <span class="h-1.5 w-1.5 shrink-0 rounded-full bg-current" aria-hidden="true" />
    {{ label }}
  </span>
</template>
