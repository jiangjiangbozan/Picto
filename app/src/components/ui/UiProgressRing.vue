<script setup lang="ts">
/**
 * @description 环形进度原语：SVG 圆环 + 语义色描边，用于掌握度/完成度等成就可视化。
 * 墨线隐喻：进度弧以主色「墨线」逐渐生长；reduced-motion 下直接呈现终值。
 * 颜色一律 currentColor 消费语义 token，浅深主题自动适配。
 */
import { computed } from 'vue'

const props = withDefaults(
  defineProps<{
    /** 0–1 之间的进度；越界值会被钳制。 */
    value: number
    /** 环直径（px）。 */
    size?: number
    /** 描边宽度（px）。 */
    stroke?: number
    /** 中心主文字（通常是数值）。 */
    label: string
    /** 中心副文字。 */
    caption?: string
  }>(),
  { size: 88, stroke: 7, caption: '' },
)

const clamped = computed(() => Math.min(1, Math.max(0, props.value)))
const radius = computed(() => (props.size - props.stroke) / 2)
const circumference = computed(() => 2 * Math.PI * radius.value)
/** 墨线长度：按进度截取弧长；方向从 12 点顺时针。 */
const dashLength = computed(() => circumference.value * clamped.value)

const ariaLabel = computed(() => `${props.label}${props.caption ? `，${props.caption}` : ''}，进度 ${Math.round(clamped.value * 100)}%`)
</script>

<template>
  <div
    class="progress-ring inline-flex flex-col items-center gap-1"
    role="img"
    :aria-label="ariaLabel"
  >
    <svg :width="size" :height="size" :viewBox="`0 0 ${size} ${size}`" aria-hidden="true">
      <!-- 底环：次级纸色 -->
      <circle
        :cx="size / 2"
        :cy="size / 2"
        :r="radius"
        fill="none"
        stroke="var(--c-surface-muted)"
        :stroke-width="stroke"
      />
      <!-- 进度弧：主色墨线，240ms 平滑生长（reduced-motion 降级为直显） -->
      <circle
        class="progress-ring-arc"
        :cx="size / 2"
        :cy="size / 2"
        :r="radius"
        fill="none"
        stroke="currentColor"
        :stroke-width="stroke"
        stroke-linecap="round"
        :stroke-dasharray="`${dashLength} ${circumference}`"
        :transform="`rotate(-90 ${size / 2} ${size / 2})`"
      />
    </svg>
    <div class="progress-ring-center">
      <span class="type-numeric text-lg text-text">{{ label }}</span>
      <span v-if="caption" class="text-[10px] text-muted">{{ caption }}</span>
    </div>
  </div>
</template>

<style scoped>
.progress-ring {
  position: relative;
}

.progress-ring-arc {
  transition: stroke-dasharray var(--duration-slow) var(--ease-standard);
}

/* 数值居中叠在环上。 */
.progress-ring-center {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0;
  line-height: 1.1;
  pointer-events: none;
}

@media (prefers-reduced-motion: reduce) {
  .progress-ring-arc {
    transition: none;
  }
}
</style>