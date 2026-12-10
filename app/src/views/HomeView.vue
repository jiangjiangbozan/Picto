<script setup lang="ts">
// 首页（PRD 4.1）：首屏一个主按钮，从打开应用到第一张学习卡不超过 2 次点击；
// 有待复习卡时默认先进复习队列（mixed 模式），到期量只做展示，不自动篡改。
// 组件不直接操作数据库：数据来自服务层，进入学习页只带模式参数。
import { ElBadge, ElButton, ElDatePicker, ElSelect, ElOption, ElSkeleton, ElStatistic, ElTag } from 'element-plus'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { RouterLink, useRouter } from 'vue-router'
import WeekLoad from '@/components/home/WeekLoad.vue'
import StudyCalendar from '@/components/home/StudyCalendar.vue'
import OnboardingDialog from '@/components/home/OnboardingDialog.vue'
import UiPanel from '@/components/ui/UiPanel.vue'
import { projectNextWeekLoad, todayInBusinessZone, type CalendarCell, type LoadProjectionItem } from '@/core/dayStats'
import { buildExamPlan, evaluatePlanExecution } from '@/core/plan'
import { bandGap, buildTrend } from '@/core/examTrend'
import type { SessionMode } from '@/models/learning'
import { getPack } from '@/packs/environment-60'
import { dailyStatsService } from '@/services/dailyStatsService'
import { allEntries, ensureEntryCatalog, onEntryCatalogChange } from '@/services/entryCatalog'
import { examService } from '@/services/examService'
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
/** 词书目录异步就绪后刷新总数；组件卸载时取消订阅。 */
let stopCatalogWatch: (() => void) | null = null

/** 备考计划：考试日期未设置时不展示倒计时，只留一个入口，避免空状态喧宾夺主。 */
const examDate = ref('')
const targetBand = ref(7)
const startedEntries = ref(0)
/** 计划分母：词包 ∪ 已导入词书（只算词包会把 8000/9400 词书的学习者算成「已学完」）。 */
const totalEntries = ref(0)
// 新手引导开关：settings.onboarded 为 true（或用户点过一次）后不再出现。
const showOnboarding = ref(false)

function finishOnboarding(): void {
  showOnboarding.value = false
  void settingsService.setOnboarded()
}
/** 今天首次进入学习的词数：计划执行校验与「只报计划不报执行」的修补。 */
const newLearnedToday = ref(0)
const restDays = ref<string[]>([])
const latestBand = ref<number | null>(null)
const today = computed(() => todayInBusinessZone(Date.now()))
const plan = computed(() =>
  examDate.value
    ? buildExamPlan({
        examDate: examDate.value,
        today: today.value,
        totalEntries: totalEntries.value,
        startedEntries: startedEntries.value,
        dailyNewGoal: dailyNewGoal.value,
        restDays: restDays.value,
      })
    : null,
)
/** 今日执行进度：计划要求与今天实际新学量的差值，未设置考试日时不展示。 */
const execution = computed(() => (plan.value ? evaluatePlanExecution(plan.value, newLearnedToday.value) : null))
const planGapText = computed(() => {
  if (latestBand.value === null) return '还没有机考成绩，先做一套再谈差距。'
  const diff = Math.round((latestBand.value - targetBand.value) * 10) / 10
  return diff >= 0
    ? `最近模考听力+阅读均分 ${latestBand.value}，已达目标 ${targetBand.value}。`
    : `最近模考听力+阅读均分 ${latestBand.value}，距目标 ${targetBand.value} 还差 ${Math.abs(diff)}。`
})

async function saveExamDate(value: string | null): Promise<void> {
  await settingsService.setExamDate(value ?? undefined)
  examDate.value = value ?? ''
}

async function saveTargetBand(value: number): Promise<void> {
  targetBand.value = value
  await settingsService.setTargetBand(value)
}

const dueTotal = computed(() => dueLearning.value + dueReview.value)
const suggestedNewCount = computed(() => Math.min(newAvailable.value, dailyNewGoal.value))

/** 功能入口网格（区别于主学习路径的次级功能）。 */
const QUICK_LINKS = [
  { path: '/words', title: '词书中心', description: '真经 / 8000 / 9400 浏览与导入' },
  { path: '/library', title: '资料库', description: '真题 PDF 与听力音频' },
  { path: '/exam', title: '机考模拟', description: '分项计时 · 自动批改' },
  { path: '/mistakes', title: '错题与薄弱项', description: '五个模块的统一入口' },
  { path: '/dictation', title: '词汇听写', description: '三模式拼写训练' },
  { path: '/typing', title: '打字练习', description: '实时 WPM 与纠错' },
  { path: '/stats', title: '学习统计', description: '打卡与留存分析' },
] as const

/** 目标分可选值：雅思写作口语不自动评分，这里只对听力+阅读的均分设目标。 */
const BAND_OPTIONS = [5, 5.5, 6, 6.5, 7, 7.5, 8, 8.5]

/** 预计耗时区间：按复习卡 20–30 秒、新词 30–45 秒估算，仅供安排时间参考。 */
const estimatedMinutes = computed(() => {
  const secondsLow = dueTotal.value * 20 + suggestedNewCount.value * 30
  const secondsHigh = dueTotal.value * 30 + suggestedNewCount.value * 45
  return { low: Math.max(1, Math.round(secondsLow / 60)), high: Math.max(1, Math.round(secondsHigh / 60)) }
})

function onStartStudy(mode: SessionMode): void {
  router.push({ path: '/study', query: { mode } })
}

function refreshTotalEntries(): void {
  totalEntries.value = allEntries().length
}

onMounted(async () => {
  stopCatalogWatch = onEntryCatalogChange(refreshTotalEntries)
  await bootstrapPack()
  // 新手引导（P2）：只读设置，不阻塞首屏数据；未引导过的用户看到三步清单。
  void settingsService.getOnboarded().then((done) => {
    showOnboarding.value = !done
  })
  const now = Date.now()
  const [
    due,
    newIds,
    goal,
    paused,
    upcomingCards,
    streakValue,
    grid,
    dueChecks,
    examDay,
    target,
    rest,
    learned,
    attempts,
    learnedToday,
  ] = await Promise.all([
      studyService.getDueCounts(now),
      studyService.getAvailableNewEntryIds(),
      settingsService.getDailyNewGoal(),
      settingsService.getNewCardsPaused(),
      studyService.getUpcomingDueCards(now),
      dailyStatsService.getStreak(now),
      dailyStatsService.getCalendarGrid(now),
      recallService.getDueChecks(now),
      settingsService.getExamDate(),
      settingsService.getTargetBand(),
      settingsService.getRestDays(),
      studyService.getLearnedEntryCount(),
      examService.listRecentAttempts(),
      studyService.getNewLearnedToday(now),
    ])
  // 先按词包显示可用总数，词书目录在后台补齐后再刷新；不让 1.7 万条例词拖住首屏。
  totalEntries.value = pack.entries.length
  void ensureEntryCatalog()
    .then(refreshTotalEntries)
    .catch((error: unknown) => {
      // 词书目录不可用时首页仍可用静态词包：显式记录，不假装目录已就绪。
      console.warn('词书目录加载失败，首页暂按静态词包统计：', error)
    })
  newLearnedToday.value = learnedToday
  dueLearning.value = due.learning
  dueReview.value = due.review
  newAvailable.value = newIds.length
  dailyNewGoal.value = goal
  streak.value = streakValue
  dueRecalls.value = dueChecks.length
  calendarGrid.value = grid
  examDate.value = examDay ?? ''
  targetBand.value = target
  restDays.value = [...rest]
  startedEntries.value = learned
  latestBand.value = bandGap(buildTrend(attempts), target).latest
  // 7 日负载：新词部分沿用“今日完成目标新词且均评 Good”的假设（PRD 6.4“预计”）。
  const projectedNewCount = paused ? 0 : Math.min(newIds.length, goal)
  weekLoad.value = projectNextWeekLoad(todayInBusinessZone(now), now, upcomingCards, projectedNewCount)
  loaded.value = true
})

onBeforeUnmount(() => {
  stopCatalogWatch?.()
  stopCatalogWatch = null
})
</script>

<template>
  <el-skeleton :loading="!loaded" animated :rows="6">
    <div class="space-y-6">
      <section class="space-y-1">
        <h1 class="text-2xl font-bold text-text">今日学习</h1>
        <p class="text-sm text-muted">{{ pack.title }} · {{ pack.entries.length }} 词</p>
      </section>

      <UiPanel class="space-y-4">
        <div class="grid grid-cols-2 gap-4">
          <el-statistic title="今日到期复习" :value="dueTotal" />
          <el-statistic title="建议新词" :value="suggestedNewCount" />
        </div>
        <p class="text-sm text-muted">
          预计用时 {{ estimatedMinutes.low }}–{{ estimatedMinutes.high }} 分钟
          <span v-if="dueLearning > 0">· 含 {{ dueLearning }} 张 10 分钟短复习</span>
        </p>

        <el-button type="primary" size="large" round class="w-full shadow-card" @click="onStartStudy('mixed')">
          开始今日学习
        </el-button>

        <div class="flex flex-wrap gap-2">
          <el-button round @click="onStartStudy('review')">只复习</el-button>
          <el-button round @click="onStartStudy('new')">只学新词</el-button>
          <el-button round @click="onStartStudy('light')">5 分钟轻量</el-button>
          <el-badge :value="dueRecalls" :hidden="dueRecalls === 0">
            <el-button round @click="router.push('/recall')">回忆检查</el-button>
          </el-badge>
        </div>
      </UiPanel>

      <!-- 备考计划：考试日 + 目标分 + 反推每日词量 -->
      <UiPanel class="space-y-3">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h2 class="text-sm font-semibold text-text">备考计划</h2>
          <div class="flex items-center gap-2 text-xs text-muted">
            <span>目标分</span>
            <ElSelect :model-value="targetBand" size="small" class="w-20" @update:model-value="saveTargetBand">
              <ElOption v-for="band in BAND_OPTIONS" :key="band" :label="String(band)" :value="band" />
            </ElSelect>
          </div>
        </div>
        <div class="flex flex-wrap items-center gap-2 text-xs text-muted">
          <span>考试日期</span>
          <ElDatePicker
            :model-value="examDate || null"
            type="date"
            size="small"
            value-format="YYYY-MM-DD"
            placeholder="未设置"
            @update:model-value="saveExamDate"
          />
          <span v-if="plan" class="text-muted">已设置休息日 {{ restDays.length }} 天（设置页可改）</span>
        </div>
        <template v-if="plan">
          <div class="grid grid-cols-3 gap-2 text-center">
            <div>
              <p class="font-mono text-xl font-bold tabular-nums" :class="plan.daysLeft < 0 ? 'text-danger' : 'text-text'">
                {{ plan.daysLeft }}
              </p>
              <p class="text-xs text-muted">{{ plan.daysLeft < 0 ? '考试日已过' : '距考试天数' }}</p>
            </div>
            <div>
              <p class="font-mono text-xl font-bold tabular-nums text-text">{{ plan.remainingEntries }}</p>
              <p class="text-xs text-muted">还没开始的词</p>
            </div>
            <div>
              <p class="font-mono text-xl font-bold tabular-nums text-primary">{{ plan.requiredPerDay }}</p>
              <p class="text-xs text-muted">每日新词下限</p>
            </div>
          </div>
          <ElTag :type="plan.onTrack ? 'success' : 'warning'" size="small">
            {{
              plan.onTrack
                ? `按每天 ${plan.dailyNewGoal} 个的节奏，考前可以过完一遍`
                : `当前每天 ${plan.dailyNewGoal} 个需要 ${plan.daysNeeded} 天，建议提到 ${plan.requiredPerDay} 个`
            }}
          </ElTag>
          <div v-if="execution" class="flex flex-wrap items-center gap-2 text-xs">
            <span class="text-muted">
              今天已学新词
              <span class="font-mono font-semibold text-text">{{ execution.learned }}</span>
              / 建议 <span class="font-mono font-semibold text-text">{{ execution.target }}</span>
            </span>
            <ElTag v-if="execution.remaining === 0" type="success" size="small">今日已达标</ElTag>
            <ElTag v-else type="warning" size="small">还差 {{ execution.remaining }} 个</ElTag>
          </div>
        </template>
        <p class="text-xs text-muted">{{ planGapText }}</p>
      </UiPanel>

      <!-- 功能入口网格 -->
      <section class="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <RouterLink
          v-for="item in QUICK_LINKS"
          :key="item.path"
          :to="item.path"
          class="ui-panel tilt-3d flex flex-col gap-1 px-4 py-3 no-underline hover:border-primary"
        >
          <span class="text-sm font-semibold text-text">{{ item.title }}</span>
          <span class="text-xs text-muted">{{ item.description }}</span>
        </RouterLink>
      </section>

      <div class="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <WeekLoad :items="weekLoad" />
        <StudyCalendar :grid="calendarGrid" :streak="streak" />
      </div>

      <p class="text-xs text-muted">
        数据保存在本机浏览器，不上传。词包内容为初版草稿，正在人工审核中。
      </p>
    </div>

    <OnboardingDialog v-if="showOnboarding" @finish="finishOnboarding" />
  </el-skeleton>
</template>
