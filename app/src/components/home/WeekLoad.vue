<script setup lang="ts">
// 未来 7 天负载预览（PRD 6.4）：确定到期来自已有卡片 dueAt；
// 新词产生的复习按“今日完成新词且均评 Good”的假设估算，展示为“预计”。
// 视觉：墨线刻度图——不用 el-progress 胶囊条，改用可对比的墨色柱与题签数字。
import { computed } from 'vue'
import { weekdayOfDate, type LoadProjectionItem } from '@/core/dayStats'

const props = defineProps<{ items: LoadProjectionItem[] }>()

const WEEKDAY_NAMES = ['周一', '周二', '周三', '周四', '周五', '周六', '周日']

const maxLoad = computed(() => {
  const max = Math.max(...props.items.map((item) => item.definiteDue + item.estimatedNewReviews), 1)
  return max
})

function definitePercent(item: LoadProjectionItem): number {
  return Math.round((item.definiteDue / maxLoad.value) * 100)
}
function estimatedPercent(item: LoadProjectionItem): number {
  return Math.round((item.estimatedNewReviews / maxLoad.value) * 100)
}
function totalOf(item: LoadProjectionItem): number {
  return item.definiteDue + item.estimatedNewReviews
}

/** 投影数组首项即今天（projectNextWeekLoad 从今天起算）。 */
const TODAY_INDEX = 0
</script>

<template>
  <section class="load-chapter" aria-labelledby="load-title">
    <header class="load-head">
      <div>
        <p class="load-mark">其一 <span>·</span> 七日程</p>
        <h3 id="load-title">未来七日负载</h3>
      </div>
      <span class="load-total type-numeric">{{ items.length }} <small>日</small></span>
    </header>
    <p class="load-intro">深墨为已有到期，浅墨斜纹为预计新增；左侧数字为两者合计，柱长相比而成。</p>

    <div class="load-chart">
      <div
        v-for="(item, index) in items" :key="item.date"
        class="load-row" :class="{ 'is-today': index === TODAY_INDEX }"
      >
        <span class="load-day">{{ WEEKDAY_NAMES[weekdayOfDate(item.date)] }}</span>
        <div class="load-track">
          <span class="load-bar" :style="{ width: `${definitePercent(item)}%` }"></span>
          <span class="load-est-bar" :style="{ left: `${definitePercent(item)}%`, width: `${estimatedPercent(item)}%` }"></span>
        </div>
        <span class="load-value type-numeric">{{ totalOf(item) }}</span>
        <span class="load-est" :class="{ 'has-est': item.estimatedNewReviews > 0 }">
          {{ item.estimatedNewReviews > 0 ? `含预计 +${item.estimatedNewReviews}` : '—' }}
        </span>
      </div>
    </div>

    <footer class="load-foot">
      <span class="load-seal">墨线 · 预测</span>
      <span>按「新词评 Good」估算，仅供安排时间</span>
    </footer>
  </section>
</template>

<style scoped>
/* 墨线刻度图：无卡片外壳，靠题签眉标 + 分隔线成章。 */
.load-chapter {
  display: flex;
  flex-direction: column;
  padding-top: 2px;
}
.load-head {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  padding-bottom: 12px;
  border-bottom: 2px solid var(--c-primary);
}
.load-mark {
  margin: 0 0 4px;
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.18em;
  color: var(--c-text-faint);
}
.load-mark span { color: var(--c-cinnabar); }
.load-head h3 {
  margin: 0;
  font-family: var(--font-display);
  font-size: 22px;
  font-weight: 600;
}
.load-total {
  font-size: 13px;
  color: var(--c-text-muted);
}
.load-total small { font-size: 10px; }
.load-intro {
  margin: 12px 0 20px;
  font-size: 12px;
  line-height: 1.6;
  color: var(--c-text-muted);
}

.load-chart {
  display: flex;
  flex-direction: column;
  gap: 11px;
}
.load-row {
  display: grid;
  grid-template-columns: 34px minmax(0, 1fr) 30px 92px;
  align-items: center;
  gap: 10px;
}
.load-day {
  font-size: 12px;
  color: var(--c-text-faint);
}
.load-row.is-today .load-day {
  font-weight: 600;
  color: var(--c-primary);
}
.load-track {
  position: relative;
  height: 11px;
  border-radius: var(--radius-xs);
  background: var(--c-surface-muted);
  overflow: hidden;
}
.load-bar,
.load-est-bar {
  display: block;
  height: 100%;
  transition: width var(--duration-slow) var(--ease-standard), left var(--duration-slow) var(--ease-standard);
}
.load-bar {
  position: relative;
  z-index: 1;
  background: linear-gradient(90deg, var(--c-primary-fill), var(--c-primary));
}
/* 预计部分：浅墨斜纹，明确区别于确定值 */
.load-est-bar {
  position: absolute;
  top: 0;
  background: repeating-linear-gradient(
    45deg,
    var(--c-jade),
    var(--c-jade) 3px,
    var(--c-jade-soft) 3px,
    var(--c-jade-soft) 6px
  );
  opacity: 0.7;
}
.load-value {
  font-size: 13px;
  text-align: right;
  color: var(--c-text);
}
.load-est {
  font-size: 11px;
  color: var(--c-text-faint);
  text-align: right;
}
.load-est.has-est {
  color: var(--c-ochre);
}

.load-foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px 14px;
  margin-top: 20px;
  padding-top: 12px;
  border-top: 1px solid var(--c-divider);
  font-size: 10px;
  color: var(--c-text-faint);
}
.load-seal {
  padding: 3px 7px;
  border: 1px solid var(--c-jade);
  border-radius: var(--radius-xs);
  color: var(--c-jade);
  letter-spacing: 0.08em;
}

@media (max-width: 640px) {
  .load-row { grid-template-columns: 30px minmax(0, 1fr) 26px 76px; gap: 7px; }
  .load-est { font-size: 10px; }
}

@media (prefers-reduced-motion: reduce) {
  .load-bar { transition: none; }
}
</style>
