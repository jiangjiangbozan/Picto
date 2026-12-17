<script setup lang="ts">
// 打卡统计（PRD 4.7）：连续学习天数 + 最近 12 周日历热力图。
// 完整日=完成计划 ≥80%；轻量日=轻量模式 5 卡或 5 分钟；休息日不中断连续统计。
// 视觉：月历装帧——大号连续天数作题头，日历格以木刻点阵呈现，区别于七日程墨线图。
import { ElTooltip } from 'element-plus'
import type { CalendarCell } from '@/core/dayStats'

defineProps<{ grid: (CalendarCell | null)[][]; streak: number }>()

const LEGEND = [
  { label: '完整', className: 'is-complete' },
  { label: '轻量', className: 'is-light' },
  { label: '休息', className: 'is-rest' },
  { label: '未学', className: 'is-idle' },
] as const

const CLASSIFICATION_LABELS: Record<CalendarCell['classification'], string> = {
  complete: '完整学习',
  light: '轻量学习',
  rest: '休息日',
  idle: '未学习',
}

function cellClass(cell: CalendarCell | null): string {
  if (!cell) return 'is-blank'
  switch (cell.classification) {
    case 'complete': return 'is-complete'
    case 'light': return 'is-light'
    case 'rest': return 'is-rest'
    default: return 'is-idle'
  }
}

function cellTip(cell: CalendarCell | null): string {
  if (!cell) return ''
  return `${cell.date} · ${CLASSIFICATION_LABELS[cell.classification]}`
}
</script>

<template>
  <section class="almanac" aria-labelledby="almanac-title">
    <header class="alm-head">
      <div>
        <p class="alm-mark">其二 <span>·</span> 学痕历</p>
        <h3 id="almanac-title">打卡纪</h3>
      </div>
      <div class="streak-figure">
        <span class="streak-num type-numeric">{{ streak }}</span>
        <span class="streak-unit">日</span>
      </div>
    </header>
    <p class="alm-intro">已连续学习 <strong>{{ streak }}</strong> 日 · 最近十二周学痕</p>

    <div class="alm-grid-wrap" role="img" :aria-label="`最近十二周打卡热力图，连续学习 ${streak} 天`">
      <div v-for="(column, week) in grid" :key="week" class="alm-col">
        <el-tooltip v-for="(cell, dayOfWeek) in column" :key="dayOfWeek" :content="cellTip(cell)" placement="top">
          <span class="alm-cell" :class="cellClass(cell)" />
        </el-tooltip>
      </div>
    </div>

    <footer class="alm-foot">
      <span v-for="item in LEGEND" :key="item.label" class="alm-legend">
        <span class="alm-swatch" :class="item.className" />{{ item.label }}
      </span>
    </footer>
  </section>
</template>

<style scoped>
/* 月历装帧：与七日程不同的视觉——木刻点阵 + 大号数字题头。
   不再套白色圆角卡，改为书页右栏：左侧墨线分栏，日历落在账簿格上。 */
.almanac {
  display: flex;
  flex-direction: column;
  padding-left: clamp(16px, 2vw, 28px);
  border-left: 1px solid var(--c-divider);
}
.alm-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  padding-bottom: 12px;
  border-bottom: 2px solid var(--c-ochre);
}
.alm-mark {
  margin: 0 0 4px;
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.18em;
  color: var(--c-text-faint);
}
.alm-mark span { color: var(--c-cinnabar); }
.alm-head h3 {
  margin: 0;
  font-family: var(--font-display);
  font-size: 22px;
  font-weight: 600;
}
.streak-figure {
  display: inline-flex;
  align-items: baseline;
  gap: 3px;
  color: var(--c-cinnabar);
}
.streak-num {
  font-size: 44px;
  line-height: 0.9;
  letter-spacing: -0.03em;
}
.streak-unit {
  font-family: var(--font-display);
  font-size: 13px;
}
.alm-intro {
  margin: 12px 0 20px;
  font-size: 12px;
  color: var(--c-text-muted);
}
.alm-intro strong { color: var(--c-text); }

.alm-grid-wrap {
  display: flex;
  gap: 4px;
  overflow-x: auto;
  padding: 0 2px 8px;
  /* 账簿格：格距 16px（12px 格 + 4px 缝），横线正落在格底 */
  background: repeating-linear-gradient(180deg, transparent 0 12px, var(--c-divider) 12px 16px);
}
.alm-col {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.alm-cell {
  display: block;
  width: 12px;
  height: 12px;
  border-radius: 2px;
  transition: transform var(--duration-fast) var(--ease-standard);
}
.alm-cell:hover { transform: scale(1.25); }
.alm-cell.is-blank { background: transparent; }
.alm-cell.is-complete { background: var(--c-primary); }
.alm-cell.is-light { background: var(--c-ochre); }
.alm-cell.is-rest { background: var(--c-jade); opacity: 0.55; }
.alm-cell.is-idle { background: var(--c-surface-muted); box-shadow: inset 0 0 0 1px var(--c-divider); }

.alm-foot {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 16px;
  margin-top: 18px;
  padding-top: 12px;
  border-top: 1px solid var(--c-divider);
}
.alm-legend {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 10px;
  color: var(--c-text-faint);
}
.alm-swatch {
  width: 10px;
  height: 10px;
  border-radius: 2px;
}
.alm-swatch.is-complete { background: var(--c-primary); }
.alm-swatch.is-light { background: var(--c-ochre); }
.alm-swatch.is-rest { background: var(--c-jade); opacity: 0.55; }
.alm-swatch.is-idle { background: var(--c-surface-muted); }

@media (prefers-reduced-motion: reduce) {
  .alm-cell { transition: none; }
}
</style>
