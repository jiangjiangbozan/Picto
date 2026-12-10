<script setup lang="ts">
// @description 成绩趋势折线：用内联 SVG 画听力/阅读两条 band 曲线，不引入图表库。
// 需求背景：离线单文件分发对体积敏感，一次 trend 只需要两条折线，
// 引图表库（ECharts 等）会为一张图增加数百 KB，且主题适配要另写一套。
import { computed } from 'vue'
import type { TrendPoint } from '@/core/examTrend'
import { bandToPercent } from '@/core/examTrend'

const props = defineProps<{ points: TrendPoint[] }>()

const CHART_W = 100
const CHART_H = 40
const PAD_X = 8
const PAD_Y = 6
/** 只画 5–8 分参考线：低于 5 或高于 8 的区间在实际备考中很少用到，画满反而拥挤。 */
const GRID_BANDS = [5, 6, 7, 8]

interface Dot {
  x: number
  y: number
  band: number
  title: string
}

interface Series {
  key: 'listening' | 'reading'
  label: string
  color: string
  path: string
  dots: Dot[]
}

function xOf(index: number, count: number): number {
  if (count <= 1) return CHART_W / 2
  return PAD_X + (index * (CHART_W - PAD_X * 2)) / (count - 1)
}

function yOf(band: number): number {
  return CHART_H - PAD_Y - (bandToPercent(band) / 100) * (CHART_H - PAD_Y * 2)
}

function buildSeries(points: TrendPoint[], key: 'listening' | 'reading', label: string, color: string): Series {
  const dots: Dot[] = []
  points.forEach((point, index) => {
    const band = key === 'listening' ? point.listeningBand : point.readingBand
    if (band === null) return
    dots.push({
      x: Math.round(xOf(index, points.length) * 10) / 10,
      y: Math.round(yOf(band) * 10) / 10,
      band,
      title: `${point.paperTitle} ${band}`,
    })
  })
  return {
    key,
    label,
    color,
    path: dots.map((dot) => `${dot.x},${dot.y}`).join(' '),
    dots,
  }
}

const series = computed<Series[]>(() => [
  buildSeries(props.points, 'listening', '听力', 'var(--c-info)'),
  buildSeries(props.points, 'reading', '阅读', 'var(--c-primary)'),
])

const gridLines = computed(() =>
  GRID_BANDS.map((band) => ({ band, y: Math.round(yOf(band) * 10) / 10 })),
)
</script>

<template>
  <div>
    <div class="mb-2 flex flex-wrap items-center gap-3 text-xs text-muted">
      <span v-for="item in series" :key="item.key" class="inline-flex items-center gap-1.5">
        <span class="inline-block h-0.5 w-4" :style="{ backgroundColor: item.color }" />
        {{ item.label }}
      </span>
      <span class="text-muted/80">共 {{ points.length }} 次作答（band 1–9 纵向）</span>
    </div>
    <svg :viewBox="`0 0 ${CHART_W} ${CHART_H}`" class="h-44 w-full" role="img" aria-label="听力与阅读 band 趋势">
      <g v-for="line in gridLines" :key="line.band">
        <line
          :x1="PAD_X"
          :x2="CHART_W - PAD_X"
          :y1="line.y"
          :y2="line.y"
          stroke="var(--c-border)"
          stroke-width="0.2"
          stroke-dasharray="1 1"
        />
        <text :x="1" :y="line.y + 0.8" font-size="2.4" fill="var(--c-text-muted)">{{ line.band }}</text>
      </g>
      <g v-for="item in series" :key="item.key">
        <polyline
          v-if="item.dots.length > 1"
          :points="item.path"
          fill="none"
          :stroke="item.color"
          stroke-width="0.6"
          stroke-linejoin="round"
          stroke-linecap="round"
        />
        <circle v-for="(dot, index) in item.dots" :key="index" :cx="dot.x" :cy="dot.y" r="0.8" :fill="item.color">
          <title>{{ dot.title }}</title>
        </circle>
      </g>
    </svg>
  </div>
</template>
