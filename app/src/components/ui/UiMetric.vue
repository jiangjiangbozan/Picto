<script setup lang="ts">
/**
 * @description 指标原语：统一标签/数值/单位的层级与等宽数字，便于跨页面对齐。
 */
import { computed } from 'vue'

type MetricTone = 'default' | 'success' | 'warn' | 'danger'

const props = withDefaults(
  defineProps<{
    label: string
    value: string | number
    unit?: string
    tone?: MetricTone
  }>(),
  { unit: '', tone: 'default' },
)

const TONE_CLASSES: Record<MetricTone, string> = {
  default: 'text-text',
  success: 'text-primary',
  warn: 'text-warn',
  danger: 'text-danger',
}

const toneClass = computed(() => TONE_CLASSES[props.tone])
</script>

<template>
  <div class="min-w-0">
    <p class="text-xs text-muted">{{ label }}</p>
    <p class="mt-0.5 text-lg font-semibold tabular-nums" :class="toneClass">
      {{ value }}<span v-if="unit" class="ml-0.5 text-xs font-normal text-muted">{{ unit }}</span>
    </p>
  </div>
</template>
