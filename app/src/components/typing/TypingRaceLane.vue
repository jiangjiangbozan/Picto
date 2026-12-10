<script setup lang="ts">
/**
 * @description 竞速追赶（双泳道进度条，替代原 3D 卡通赛道）：不用角色插画与透视地面，
 * 只用上下两条泳道、一句配速员台词和一个「对手正在输入」窗口表达追赶。
 * 设计取向：留白优先、无装饰动画，颜色只承担状态（领先/逼近/反超）；
 * 标记位移用 300ms 线性过渡跟随实时配速，克制不抢注意力。
 */
import { Odometer } from '@element-plus/icons-vue'
import { ElIcon } from 'element-plus'
import { computed } from 'vue'
import type { ChaseStatus, ChaseTrend, CoachTone } from '@/core/typing'
import UiStatusPill from '@/components/ui/UiStatusPill.vue'

const props = withDefaults(
  defineProps<{
    playerProgress: number
    rivalProgress: number
    playerWpm: number
    rivalWpm: number
    gapPercent: number
    status: ChaseStatus
    trend: ChaseTrend
    coachText: string
    coachTone: CoachTone
    /** 预计追上的秒数；null 表示按当前配速追不上。 */
    etaSeconds: number | null
    /** 对手当前所在的原文片段，用于展示“后面有人在打字”。 */
    sample: { before: string; current: string; after: string; atEnd: boolean }
    playerFinished?: boolean
    rivalFinished?: boolean
  }>(),
  { playerFinished: false, rivalFinished: false },
)

const STATUS_LABEL: Record<ChaseStatus, string> = {
  idle: '准备',
  won: '已冲线',
  lost: '对手先到',
  ahead: '领先',
  closing: '对手逼近',
  chasing: '追赶中',
  overtaken: '已被反超',
}
const STATUS_TONE: Record<ChaseStatus, 'neutral' | 'success' | 'warn' | 'danger'> = {
  idle: 'neutral',
  won: 'success',
  lost: 'danger',
  ahead: 'success',
  closing: 'warn',
  chasing: 'warn',
  overtaken: 'danger',
}
const TREND_LABEL: Record<ChaseTrend, string> = {
  gaining: '对手正在加速 · ',
  steady: '',
  losing: '',
}
const COACH_TONE_CLASS: Record<CoachTone, string> = {
  neutral: 'bg-border',
  success: 'bg-primary',
  warn: 'bg-warn',
  danger: 'bg-danger',
}

const statusLabel = computed(() => STATUS_LABEL[props.status])
const statusTone = computed(() => STATUS_TONE[props.status])
/** 只有被反超才把对手泳道切成警告色；“逼近”由状态徽标与台词表达，避免颜色过度使用。 */
const rivalPressure = computed(() => props.status === 'overtaken')
const gapLabel = computed(() => {
  if (props.status === 'idle') return '双方在起点'
  if (Math.abs(props.gapPercent) < 0.5) return '几乎并肩'
  const distance = Math.abs(props.gapPercent).toFixed(1)
  return props.gapPercent >= 0 ? `领先 ${distance}%` : `落后 ${distance}%`
})
const rivalMarkerClass = computed(() => (rivalPressure.value ? 'bg-warn' : 'bg-muted'))
const rivalFillClass = computed(() => (rivalPressure.value ? 'bg-warn/30' : 'bg-muted/30'))

const etaText = computed(() => {
  if (props.playerFinished) return '你已冲线'
  if (props.rivalFinished) return '对手已冲线'
  if (props.status === 'idle') return '敲第一个字开始'
  if (props.etaSeconds !== null) {
    const seconds = props.etaSeconds
    const duration = seconds < 60 ? `${seconds} 秒` : `${Math.ceil(seconds / 60)} 分钟`
    return `约 ${duration}后追上`
  }
  // 瞬时速度差不足以算出追上时间时，按实际差距描述局面，不与“对手逼近”自相矛盾。
  if (props.rivalProgress > props.playerProgress) return '对手已在前面'
  if (Math.abs(props.gapPercent) <= 3) return '两边几乎并肩'
  return '对手暂时追不上'
})
</script>

<template>
  <section class="rounded-card border border-border bg-surface p-4" aria-label="竞速追赶">
    <div class="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
      <div class="flex items-center gap-2">
        <span class="text-sm font-semibold text-text">竞速追赶</span>
        <UiStatusPill :label="statusLabel" :tone="statusTone" />
      </div>
      <p class="flex items-center gap-3 text-xs tabular-nums text-muted">
        <span class="flex items-center gap-1.5">
          <span class="h-1 w-3 rounded-pill bg-primary" aria-hidden="true" />你
          <strong class="font-semibold text-text">{{ Math.round(playerWpm) }}</strong>
        </span>
        <span class="flex items-center gap-1.5">
          <span class="h-1 w-3 rounded-pill bg-muted" aria-hidden="true" />对手
          <strong class="font-semibold text-text">{{ Math.round(rivalWpm) }}</strong>
        </span>
        <span>WPM</span>
      </p>
    </div>

    <!-- 双泳道：上为你、下为对手；长度差就是差距，贴在一起时两条也各自可见。 -->
    <div
      class="relative mx-1 space-y-2"
      role="img"
      :aria-label="`竞速进度：你 ${Math.round(playerProgress * 100)}%，对手 ${Math.round(rivalProgress * 100)}%`"
    >
      <div class="relative h-2 rounded-pill bg-surface-muted">
        <div
          class="race-track-move absolute inset-y-0 left-0 rounded-pill bg-primary/25"
          :style="{ width: `${playerProgress * 100}%` }"
        />
        <span
          class="race-track-move absolute top-1/2 h-3.5 w-0.5 -translate-x-1/2 -translate-y-1/2 rounded-pill bg-primary"
          :style="{ left: `${playerProgress * 100}%` }"
        />
      </div>
      <div class="relative h-2 rounded-pill bg-surface-muted">
        <div
          class="race-track-move absolute inset-y-0 left-0 rounded-pill"
          :class="rivalFillClass"
          :style="{ width: `${rivalProgress * 100}%` }"
        />
        <span
          class="race-track-move absolute top-1/2 h-3 w-0.5 -translate-x-1/2 -translate-y-1/2 rounded-pill"
          :class="rivalMarkerClass"
          :style="{ left: `${rivalProgress * 100}%` }"
        />
      </div>
      <div class="absolute inset-y-0 right-0 w-px bg-border" aria-hidden="true" />
    </div>

    <div class="mt-1.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[11px] text-muted">
      <span class="tabular-nums" :class="gapPercent >= 0 ? 'text-primary' : 'text-warn'">{{ gapLabel }}</span>
      <span class="tabular-nums">{{ TREND_LABEL[trend] }}{{ etaText }}</span>
    </div>

    <!-- 配速员：一句事实 + 一个下一步动作，不堆感叹号。 -->
    <div class="mt-3 flex items-stretch gap-2 rounded-card border border-border bg-surface-muted px-3 py-2">
      <span class="w-0.5 shrink-0 rounded-pill" :class="COACH_TONE_CLASS[coachTone]" aria-hidden="true" />
      <span class="mt-px flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-surface text-muted" aria-hidden="true">
        <el-icon :size="13"><Odometer /></el-icon>
      </span>
      <p class="text-xs leading-relaxed text-text">{{ coachText }}</p>
    </div>

    <!-- “后面有人在打字”的实证：对手当前位置的原文片段，只做低对比度展示。 -->
    <p v-if="!sample.atEnd" class="mt-2 truncate font-mono text-[11px] text-muted">
      对手正在输入 ·
      <span class="whitespace-pre opacity-60">{{ sample.before }}</span><span class="rounded-sm bg-primary-soft px-0.5 text-primary">{{ sample.current }}</span><span class="whitespace-pre opacity-60">{{ sample.after }}</span>
    </p>
  </section>
</template>
