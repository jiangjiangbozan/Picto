<script setup lang="ts">
// 迷你折线（通用 UI 组件）：单序列数字 → 内联 SVG 折线，无坐标轴与图例。
// 两个以上消费者（stats 页跨周趋势的四条线）；null 点断开连线（如某周无模考成绩）。
// 尺寸固定 viewBox 自适应缩放，深浅主题用 currentColor 描边。
import { computed } from 'vue'

const props = withDefaults(
  defineProps<{
    /** 数据点（按 x 轴升序）；null 断开连线。 */
    points: Array<number | null>
    width?: number
    height?: number
    /** 末点数值后缀，如 “%”“ 词”。 */
    valueSuffix?: string
  }>(),
  { width: 220, height: 48, valueSuffix: '' },
)

const PAD = 3

const allValues = computed(() => props.points.filter((value): value is number => value !== null))
const maxValue = computed(() => Math.max(...allValues.value, 1))

const coords = computed(() =>
  props.points.flatMap((value, index) => {
    if (value === null) return []
    const count = props.points.length
    const stepX = count === 1 ? 0 : (props.width - PAD * 2) / (count - 1)
    return [{
      value,
      index,
      x: count === 1 ? props.width / 2 : PAD + index * stepX,
      y: props.height - PAD - (value / maxValue.value) * (props.height - PAD * 2),
    }]
  }),
)

/** 最后一个非 null 点：既画实心点，也在右上角标数值，避免用户只能猜折线高度。 */
const lastPoint = computed(() => coords.value[coords.value.length - 1])

const ariaLabel = computed(() => {
  if (allValues.value.length === 0) return '趋势折线图，暂无数据'
  const latest = lastPoint.value
  return `趋势折线图，共 ${allValues.value.length} 个数据点，最后一点 ${latest?.value ?? '—'}${props.valueSuffix}`
})

/** 归一化坐标：null 点不产生 path 段。 */
const pathD = computed(() => {
  const count = props.points.length
  if (count === 0) return ''
  const stepX = count === 1 ? 0 : (props.width - PAD * 2) / (count - 1)
  let d = ''
  let penDown = false
  props.points.forEach((value, index) => {
    if (value === null) {
      penDown = false
      return
    }
    const x = count === 1 ? props.width / 2 : PAD + index * stepX
    const y = props.height - PAD - (value / maxValue.value) * (props.height - PAD * 2)
    d += `${penDown ? ' L' : ' M'}${x.toFixed(1)},${y.toFixed(1)}`
    penDown = true
  })
  return d.trim()
})
</script>

<template>
  <svg
    :width="width"
    :height="height"
    :viewBox="`0 0 ${width} ${height}`"
    role="img"
    :aria-label="ariaLabel"
    class="text-primary"
  >
    <path
      v-if="pathD"
      :d="pathD"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
    />
    <template v-if="pathD">
      <circle
        v-for="point in coords"
        :key="point.index"
        :cx="point.x"
        :cy="point.y"
        :r="point.index === lastPoint?.index ? 3 : 2"
        fill="currentColor"
        :opacity="point.index === lastPoint?.index ? 1 : 0.55"
      >
        <title>第 {{ point.index + 1 }} 周：{{ point.value }}{{ valueSuffix }}</title>
      </circle>
      <text
        v-if="lastPoint"
        :x="width - PAD"
        :y="lastPoint.y < 14 ? lastPoint.y + 14 : lastPoint.y - 6"
        text-anchor="end"
        class="fill-current text-[10px] font-medium"
      >
        {{ lastPoint.value }}{{ valueSuffix }}
      </text>
    </template>
    <text
      v-else
      :x="width / 2"
      :y="height / 2 + 4"
      text-anchor="middle"
      class="fill-current text-[10px] opacity-50"
    >
      暂无数据
    </text>
  </svg>
</template>
