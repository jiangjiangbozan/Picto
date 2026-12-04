<script setup lang="ts">
// 首页（PRD 4.1）：首屏一个主按钮，从打开应用到第一张学习卡不超过 2 次点击；
// 有待复习卡时默认先进复习队列（mixed 模式），到期量只做展示，不自动篡改。
// 组件不直接操作数据库：数据来自服务层，进入学习页只带模式参数。
import { ElBadge, ElButton, ElSkeleton, ElStatistic } from 'element-plus'
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import WeekLoad from '@/components/home/WeekLoad.vue'
import StudyCalendar from '@/components/home/StudyCalendar.vue'
import { projectNextWeekLoad, todayInBusinessZone, type CalendarCell, type LoadProjectionItem } from '@/core/dayStats'
import type { SessionMode } from '@/models/learning'
import { getPack } from '@/packs/environment-60'
import { dailyStatsService } from '@/services/dailyStatsService'
import { bootstrapPack } from '@/services/packService'
import { recallService } from '@/services/recallService'
import { settingsService } from '@/services/settingsService'
import { studyService } from '@/services/studyService'

const router = useRouter()

const loaded = ref(false)
const dueLearning = ref(0)
const dueReview = ref(0)
const newAvailable = ref(0)
const dailyNewGoal = ref(10)
const streak = ref(0)
const dueRecalls = ref(0)
const calendarGrid = ref<(CalendarCell | null)[][]>([])
const weekLoad = ref<LoadProjectionItem[]>([])
const pack = getPack()

const dueTotal = computed(() => dueLearning.value + dueReview.value)
const suggestedNewCount = computed(() => Math.min(newAvailable.value, dailyNewGoal.value))

/** 预计耗时区间：按复习卡 20–30 秒、新词 30–45 秒估算，仅供安排时间参考。 */
const estimatedMinutes = computed(() => {
  const secondsLow = dueTotal.value * 20 + suggestedNewCount.value * 30
  const secondsHigh = dueTotal.value * 30 + suggestedNewCount.value * 45
  return { low: Math.max(1, Math.round(secondsLow / 60)), high: Math.max(1, Math.round(secondsHigh / 60)) }
})

function onStartStudy(mode: SessionMode): void {
  router.push({ path: '/study', query: { mode } })
}

onMounted(async () => {
  await bootstrapPack()
  const now = Date.now()
  const [due, newIds, goal, paused, upcomingCards, streakValue, grid, dueChecks] = await Promise.all([
    studyService.getDueCounts(now),
    studyService.getAvailableNewEntryIds(),
    settingsService.getDailyNewGoal(),
    settingsService.getNewCardsPaused(),
    studyService.getUpcomingDueCards(now),
    dailyStatsService.getStreak(now),
    dailyStatsService.getCalendarGrid(now),
    recallService.getDueChecks(now),
  ])
  dueLearning.value = due.learning
  dueReview.value = due.review
  newAvailable.value = newIds.length
  dailyNewGoal.value = goal
  streak.value = streakValue
  dueRecalls.value = dueChecks.length
  calendarGrid.value = grid
  // 7 日负载：新词部分沿用“今日完成目标新词且均评 Good”的假设（PRD 6.4“预计”）。
  const projectedNewCount = paused ? 0 : Math.min(newIds.length, goal)
  weekLoad.value = projectNextWeekLoad(todayInBusinessZone(now), now, upcomingCards, projectedNewCount)
  loaded.value = true
})
</script>

<template>
  <el-skeleton :loading="!loaded" animated :rows="6">
    <div class="space-y-6">
      <section class="space-y-2">
        <h1 class="text-2xl font-bold">今日学习</h1>
        <p class="text-sm text-muted">{{ pack.title }} · {{ pack.entries.length }} 词</p>
      </section>

      <section class="rounded-xl border border-border bg-surface p-5 space-y-4">
        <div class="grid grid-cols-2 gap-4">
          <el-statistic title="今日到期复习" :value="dueTotal" />
          <el-statistic title="建议新词" :value="suggestedNewCount" />
        </div>
        <p class="text-sm text-muted">
          预计用时 {{ estimatedMinutes.low }}–{{ estimatedMinutes.high }} 分钟
          <span v-if="dueLearning > 0">· 含 {{ dueLearning }} 张 10 分钟短复习</span>
        </p>

        <el-button type="primary" size="large" class="w-full" @click="onStartStudy('mixed')">
          开始今日学习
        </el-button>

        <div class="flex flex-wrap gap-2">
          <el-button @click="onStartStudy('review')">只复习</el-button>
          <el-button @click="onStartStudy('new')">只学新词</el-button>
          <el-button @click="onStartStudy('light')">5 分钟轻量</el-button>
          <el-button @click="router.push('/dictation')">词汇听写</el-button>
          <el-badge :value="dueRecalls" :hidden="dueRecalls === 0">
            <el-button @click="router.push('/recall')">回忆检查</el-button>
          </el-badge>
          <el-button @click="router.push('/words')">词包浏览</el-button>
          <el-button @click="router.push('/typing')">打字练习</el-button>
          <el-button @click="router.push('/stats')">学习统计</el-button>
        </div>
      </section>

      <WeekLoad :items="weekLoad" />
      <StudyCalendar :grid="calendarGrid" :streak="streak" />

      <p class="text-xs text-muted">
        数据保存在本机浏览器，不上传。词包内容为初版草稿，正在人工审核中。
      </p>
    </div>
  </el-skeleton>
</template>
