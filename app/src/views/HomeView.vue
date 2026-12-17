<script setup lang="ts">
// 首页（PRD 4.1）：首屏一个主按钮，从打开应用到第一张学习卡不超过 2 次点击；
// 有待复习卡时默认先进复习队列（mixed 模式），到期量只做展示，不自动篡改。
// 组件不直接操作数据库：数据来自服务层，进入学习页只带模式参数。
//
// 第二轮重构：首页是一幅可展可收的绢本青绿长卷。
// 卷首为引首（题名与今日功课），卷一为备考账目，卷二为常修课业目录，卷三为学记数据。
// 画意（原创《千里江山》SVG）贯贯全卷，四卷依次横向展开。
// 业务能力与跳转路径保持不变，只重组信息与视觉表达。
import { ElBadge, ElDatePicker, ElSelect, ElOption, ElSkeleton, ElTag } from 'element-plus'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import WeekLoad from '@/components/home/WeekLoad.vue'
import StudyCalendar from '@/components/home/StudyCalendar.vue'
import OnboardingDialog from '@/components/home/OnboardingDialog.vue'
import ScrollStage from '@/components/home/ScrollStage.vue'
import CatalogueEntries from '@/components/home/CatalogueEntries.vue'
import { projectNextWeekLoad, todayInBusinessZone, type CalendarCell, type LoadProjectionItem } from '@/core/dayStats'
import { buildExamPlan, evaluatePlanExecution } from '@/core/plan'
import { bandGap, buildTrend } from '@/core/examTrend'
import type { SessionMode } from '@/models/learning'
import { getPack } from '@/packs/environment-60'
import { dailyStatsService } from '@/services/dailyStatsService'
import { ensureEntryCatalog, onEntryCatalogChange } from '@/services/entryCatalog'
import { examService } from '@/services/examService'
import { bootstrapPack } from '@/services/packService'
import { recallService } from '@/services/recallService'
import { settingsService } from '@/services/settingsService'
import { studyPlanService, type ActiveBookSummary } from '@/services/studyPlanService'
import { studyService } from '@/services/studyService'

const router = useRouter()

const loaded = ref(false)
const dueLearning = ref(0)
const dueReview = ref(0)
const newAvailable = ref(0)
const dailyNewGoal = ref(10)
const newCardsPaused = ref(false)
const streak = ref(0)
const dueRecalls = ref(0)
const calendarGrid = ref<(CalendarCell | null)[][]>([])
const weekLoad = ref<LoadProjectionItem[]>([])
const pack = getPack()
/** 当前学习词书：首页的到期、新词、计划和总词数都只按这一本统计，避免多书混学。 */
const activeBook = ref<ActiveBookSummary | null>(null)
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
const suggestedNewCount = computed(() =>
  newCardsPaused.value ? 0 : Math.min(newAvailable.value, dailyNewGoal.value),
)

/**
 * 备考计划的三个数字：设了考期就按计划推算；没设考期时退回词书真实进度，
 * 避免空状态把整节掏空。
 */
const planFigures = computed(() => {
  const remaining = Math.max(0, totalEntries.value - startedEntries.value)
  if (!plan.value) {
    return [
      { value: '—', label: '未设考期', tone: 'plain' },
      { value: String(remaining), label: '未开始的词', tone: 'plain' },
      { value: String(dailyNewGoal.value), label: '每日新词', tone: 'primary' },
    ]
  }
  return [
    {
      value: String(plan.value.daysLeft),
      label: plan.value.daysLeft < 0 ? '考试日已过' : '距考天数',
      tone: plan.value.daysLeft < 0 ? 'over' : 'plain',
    },
    { value: String(plan.value.remainingEntries), label: '未开始的词', tone: 'plain' },
    { value: String(plan.value.requiredPerDay), label: '每日下限', tone: 'primary' },
  ]
})

/**
 * 目录入口分三级（视觉层级 ≠ 功能删减，全部原有跳转保留）：
 *  甲 · 图版：主入口，整幅插画 + 大题名；
 *  乙 · 索引行：次级入口，缩略图 + 编号 + 短说明，各取一种传统颜料；
 *  丙 · 书目行：轻量入口，只有编号与题名。
 */
const FEATURE_ENTRY = {
  path: '/words',
  title: '词书中心',
  description: '真经 / 8000 / 9400 三套词书浏览与导入，换书即换景。',
  index: '01',
  accent: '--c-paint-stone-blue',
  plate: 'books',
} as const

const INDEX_ENTRIES = [
  { path: '/exam', title: '机考模拟', description: '分项计时 · 自动批改', index: '02', accent: '--c-paint-indigo', plate: 'exam' },
  { path: '/dictation', title: '词汇听写', description: '三模式拼写训练', index: '03', accent: '--c-cinnabar', plate: 'writing' },
  { path: '/synonym', title: '同义替换', description: '听读命题的换说法训练', index: '04', accent: '--c-ochre', plate: 'synonym' },
] as const

const FOLIO_ENTRIES = [
  { path: '/library', title: '资料库', description: '真题 PDF · 听力音频', index: '05' },
  { path: '/mistakes', title: '错题与薄弱项', description: '五模块统一入口', index: '06' },
  { path: '/typing', title: '打字练习', description: 'WPM · 实时纠错', index: '07' },
  { path: '/stats', title: '学习统计', description: '打卡 · 留存分析', index: '08' },
] as const

/** 长卷的四个卷次：与 ScrollStage 的插槽一一对应。 */
const PANELS = [
  { key: '卷首', label: '卷首', en: 'FRONTISPIECE' },
  { key: '卷一', label: '卷一', en: 'EXAM PLAN' },
  { key: '卷二', label: '卷二', en: 'PRACTICE' },
  { key: '卷三', label: '卷三', en: 'CHRONICLE' },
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

function refreshActiveBook(): void {
  if (!activeBook.value) return
  totalEntries.value = activeBook.value.wordCount
}

async function loadActiveBook(): Promise<void> {
  activeBook.value = await studyPlanService.getActiveBookSummary()
  refreshActiveBook()
}

const activeBookTitle = computed(() => activeBook.value?.title ?? pack.title)
const upcomingCards = ref<Array<{ entryId: string; dueAt: number }>>([])
const projectedNewCount = ref(0)

/** 词书目录异步就绪后，刷新当前词书的新词池与负载；不阻塞首屏。 */
async function refreshAfterCatalog(): Promise<void> {
  await loadActiveBook()
  const bookId = activeBook.value?.bookId
  if (!bookId) return
  const now = Date.now()
  const [newIds, learned, upcoming] = await Promise.all([
    studyService.getAvailableNewEntryIds(bookId),
    studyService.getLearnedEntryCount(bookId),
    studyService.getUpcomingDueCards(now, bookId),
  ])
  newAvailable.value = newIds.length
  startedEntries.value = learned
  upcomingCards.value = upcoming
  projectedNewCount.value = newCardsPaused.value ? 0 : Math.min(newIds.length, dailyNewGoal.value)
  weekLoad.value = projectNextWeekLoad(
    todayInBusinessZone(now),
    now,
    upcoming,
    projectedNewCount.value,
  )
}

onMounted(async () => {
  stopCatalogWatch = onEntryCatalogChange(() => {
    void refreshAfterCatalog()
  })
  await bootstrapPack()
  // 新手引导（P2）：只读设置，不阻塞首屏数据；未引导过的用户看到三步清单。
  void settingsService.getOnboarded().then((done) => {
    showOnboarding.value = !done
  })
  const bookId = await studyPlanService.getActiveBookId()
  activeBook.value = await studyPlanService.getActiveBookSummary()
  const now = Date.now()
  const [
    due,
    newIds,
    goal,
    paused,
    upcoming,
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
      studyService.getDueCounts(now, bookId),
      studyService.getAvailableNewEntryIds(bookId),
      settingsService.getDailyNewGoal(),
      settingsService.getNewCardsPaused(),
      studyService.getUpcomingDueCards(now, bookId),
      dailyStatsService.getStreak(now),
      dailyStatsService.getCalendarGrid(now),
      recallService.getDueChecks(now),
      settingsService.getExamDate(),
      settingsService.getTargetBand(),
      settingsService.getRestDays(),
      studyService.getLearnedEntryCount(bookId),
      examService.listRecentAttempts(),
      studyService.getNewLearnedToday(now, bookId),
    ])
  totalEntries.value = activeBook.value.wordCount
  void ensureEntryCatalog()
    .then(refreshAfterCatalog)
    .catch((error: unknown) => {
      // 词书目录不可用时首页仍可用静态词包：显式记录，不假装目录已就绪。
      console.warn('词书目录加载失败，首页暂按静态词包统计：', error)
    })
  newLearnedToday.value = learnedToday
  dueLearning.value = due.learning
  dueReview.value = due.review
  newAvailable.value = newIds.length
  dailyNewGoal.value = goal
  newCardsPaused.value = paused
  streak.value = streakValue
  dueRecalls.value = dueChecks.length
  calendarGrid.value = grid
  examDate.value = examDay ?? ''
  targetBand.value = target
  restDays.value = [...rest]
  startedEntries.value = learned
  latestBand.value = bandGap(buildTrend(attempts), target).latest
  upcomingCards.value = upcoming
  projectedNewCount.value = paused ? 0 : Math.min(newIds.length, goal)
  weekLoad.value = projectNextWeekLoad(
    todayInBusinessZone(now),
    now,
    upcomingCards.value,
    projectedNewCount.value,
  )
  loaded.value = true
})

onBeforeUnmount(() => {
  stopCatalogWatch?.()
  stopCatalogWatch = null
})
</script>

<template>
  <div class="home">
    <el-skeleton :loading="!loaded" animated :rows="6">
      <ScrollStage :panels="PANELS">
        <!-- ══ 卷首 · 引首 ══ 题名落在画幅留白处 -->
        <template #卷首>
          <div class="frontis">
            <p class="qian-tag">
              <span class="qian-dot" aria-hidden="true"></span>
              卷首 <span class="qian-sep">·</span> FRONTISPIECE
            </p>
            <h1 id="hero-title" class="display-cn">
              今日<span class="display-accent">课卷</span>
            </h1>
            <p class="display-en">One Word · One Scene</p>
            <p class="display-lede">
              {{ activeBookTitle }} · 展卷有期，温故知新。今日的功课已排在此页，翻开即读。
            </p>

            <!-- 今日焦点：一个主数字承担视觉重量，其余作注 -->
            <div class="focus">
              <div class="focus-main">
                <p class="focus-label type-folio">TODAY'S FOCUS</p>
                <p class="focus-figure">
                  <span class="focus-num type-figure">{{ dueTotal }}</span>
                  <span class="focus-unit">张</span>
                </p>
                <p class="focus-caption">今日到期 · 等待重逢</p>
              </div>
              <ul class="focus-list">
                <li>
                  <span class="fl-key">建议新词</span>
                  <span class="fl-val type-numeric">{{ suggestedNewCount }}</span>
                  <span class="fl-unit">个</span>
                </li>
                <li>
                  <span class="fl-key">预计用时</span>
                  <span class="fl-val type-numeric">{{ estimatedMinutes.low }}–{{ estimatedMinutes.high }}</span>
                  <span class="fl-unit">分</span>
                </li>
                <li v-if="dueLearning > 0">
                  <span class="fl-key">其中短复习</span>
                  <span class="fl-val type-numeric">{{ dueLearning }}</span>
                  <span class="fl-unit">张</span>
                </li>
              </ul>
            </div>

            <div class="task-actions">
              <button type="button" class="primary-action" @click="onStartStudy('mixed')">
                <span>开始今日学习</span>
                <span class="action-arrow" aria-hidden="true">→</span>
              </button>
              <div class="mode-list" role="group" aria-label="其他学习模式">
                <button type="button" @click="onStartStudy('review')">只复习</button>
                <button type="button" @click="onStartStudy('new')">只学新词</button>
                <button type="button" @click="onStartStudy('light')">5 分钟轻量</button>
                <el-badge :value="dueRecalls" :hidden="dueRecalls === 0">
                  <button type="button" @click="router.push('/recall')">回忆检查</button>
                </el-badge>
              </div>
            </div>

            <p v-if="newCardsPaused" class="task-notice is-warn">
              新词已暂停：到设置页关闭「暂停新词」后，才会按每日新词目标加入新词。
            </p>
            <p v-else-if="newAvailable === 0" class="task-notice">
              当前词书没有未学新词；可以在词书页切换或导入词书。
            </p>

            <!-- 款识：卷首右缘的竖排落款与朱印 -->
            <aside class="frontis-sign" aria-hidden="true">
              <span class="sign-text">一词一景</span>
              <span class="sign-seal">Picto</span>
            </aside>
          </div>
        </template>

        <!-- ══ 卷一 · 备考计划 ══ 账目条 -->
        <template #卷一>
          <section class="chapter" aria-labelledby="plan-title">
            <header class="chapter-head">
              <div class="chapter-heading">
                <p class="chapter-folio">卷一 <span>·</span> EXAM PLAN</p>
                <h2 id="plan-title" class="chapter-title">备考计划</h2>
              </div>
              <p class="chapter-desc">设定考期与目标分，按日推算进度</p>
            </header>

            <div class="plan">
              <div class="plan-fields">
                <label class="field">
                  <span class="field-label">考试日期</span>
                  <ElDatePicker
                    :model-value="examDate || null" type="date" size="small"
                    value-format="YYYY-MM-DD" placeholder="未设置" @update:model-value="saveExamDate"
                  />
                </label>
                <label class="field">
                  <span class="field-label">目标分</span>
                  <ElSelect :model-value="targetBand" size="small" class="band-select" @update:model-value="saveTargetBand">
                    <ElOption v-for="band in BAND_OPTIONS" :key="band" :label="String(band)" :value="band" />
                  </ElSelect>
                </label>
                <p class="rest-hint">每周休息 {{ restDays.length }} 天</p>
              </div>

              <div class="plan-body">
                <div class="plan-figures">
                  <div
                    v-for="figure in planFigures"
                    :key="figure.label"
                    class="figure"
                    :class="{
                      'is-primary': figure.tone === 'primary',
                      'is-over': figure.tone === 'over',
                      'is-empty': figure.value === '—',
                    }"
                  >
                    <strong class="type-figure">{{ figure.value }}</strong>
                    <span class="figure-label">{{ figure.label }}</span>
                  </div>
                </div>
                <div v-if="plan" class="plan-status">
                  <ElTag :type="plan.onTrack ? 'success' : 'warning'" size="small" effect="light">
                    {{ plan.onTrack ? `按每天 ${plan.dailyNewGoal} 个，考前可过完一遍` : `当前节奏需 ${plan.daysNeeded} 天，建议提到 ${plan.requiredPerDay} 个` }}
                  </ElTag>
                  <span v-if="execution" class="execution">
                    今日已学 <strong class="type-numeric">{{ execution.learned }}</strong> /
                    <strong class="type-numeric">{{ execution.target }}</strong>
                  </span>
                </div>
                <p v-else class="plan-empty">设定考试日期后，这里会按考期推算剩余天数与每日词量下限。</p>
                <p class="plan-verse type-note">{{ planGapText }}</p>
              </div>
            </div>
          </section>
        </template>

        <!-- ══ 卷二 · 常修课业 ══ 三级目录 -->
        <template #卷二>
          <section class="chapter" aria-labelledby="catalogue-title">
            <header class="chapter-head">
              <div class="chapter-heading">
                <p class="chapter-folio">卷二 <span>·</span> PRACTICE</p>
                <h2 id="catalogue-title" class="chapter-title">择一门而入</h2>
              </div>
              <p class="chapter-desc">四项核心练习 · 各取其色</p>
            </header>
            <CatalogueEntries :feature="FEATURE_ENTRY" :index="INDEX_ENTRIES" :folio="FOLIO_ENTRIES" />
          </section>
        </template>

        <!-- ══ 卷三 · 学记 ══ 数据版面 -->
        <template #卷三>
          <section class="chapter" aria-labelledby="chronicle-title">
            <header class="chapter-head">
              <div class="chapter-heading">
                <p class="chapter-folio">卷三 <span>·</span> CHRONICLE</p>
                <h2 id="chronicle-title" class="chapter-title">七日功课与学痕</h2>
              </div>
              <p class="chapter-desc">数据皆来自本机真实记录</p>
            </header>
            <div class="chronicle-grid">
              <WeekLoad :items="weekLoad" />
              <StudyCalendar :grid="calendarGrid" :streak="streak" />
            </div>
          </section>
        </template>
      </ScrollStage>

      <p class="colophon">
        <span class="colophon-mark" aria-hidden="true"></span>
        数据保存在本机浏览器，不上传。词包内容为初版草稿，正在人工审核中。
      </p>

      <OnboardingDialog v-if="showOnboarding" @finish="finishOnboarding" />
    </el-skeleton>
  </div>
</template>

<style scoped>
/* ═══════════════════════════════════════════════════════════════════
 * 现代东方博物志 · 首页长卷
 * 卷首 = 引首（题名落在画幅留白） / 卷一 = 账目 / 卷二 = 目录 / 卷三 = 学记
 * 画意由 RiversMountains 提供，贯贯全卷；各卷覆以半透明绢地，
 * 既是「画上题字」，也保证正文可读。
 * ═══════════════════════════════════════════════════════════════════ */
.home {
  --ink-rule: var(--c-divider);
}

/* ══ 卷首 · 引首 ══ */
.frontis {
  position: relative;
  max-width: 660px;
  min-height: 100%;
  padding: clamp(20px, 2.4vw, 34px) clamp(20px, 2.4vw, 36px);
}
/* 留白晕：题名背后的绢色渐隐，如画家以清水洗出的天光 */
.frontis::before {
  content: '';
  position: absolute;
  inset: -8% -6% -10% -8%;
  /* 左侧题字压在绢素之上，向右化入画意，如画家以清水洗出的留白 */
  background: linear-gradient(102deg, color-mix(in srgb, var(--c-surface) 95%, transparent) 0%, color-mix(in srgb, var(--c-surface) 88%, transparent) 44%, transparent 76%);
  pointer-events: none;
  z-index: -1;
}
.qian-tag {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  margin: 0 0 clamp(14px, 1.8vw, 22px);
  padding: 6px 12px 6px 10px;
  border: 1px solid var(--c-border);
  border-radius: 2px;
  background: color-mix(in srgb, var(--c-surface) 86%, transparent);
  color: var(--c-text);
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.18em;
  line-height: 1.2;
}
.qian-dot {
  width: 6px;
  height: 6px;
  border-radius: 1px;
  background: var(--c-cinnabar);
}
.qian-sep {
  color: var(--c-cinnabar);
}

.display-cn {
  margin: 0;
  font-family: var(--font-display);
  font-size: clamp(44px, 4.9vw, 74px);
  font-weight: 600;
  line-height: 1.08;
  letter-spacing: 0.04em;
  color: var(--c-text);
}
.display-accent {
  color: var(--c-primary);
}
.display-en {
  margin: 12px 0 0;
  font-family: var(--font-display-latin);
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.34em;
  text-transform: uppercase;
  color: var(--c-ochre);
}
.display-lede {
  margin: 16px 0 0;
  max-width: 38ch;
  font-size: 14.5px;
  line-height: 1.85;
  color: var(--c-text-muted);
}

/* 今日焦点 */
.focus {
  display: flex;
  align-items: flex-end;
  gap: clamp(20px, 2.6vw, 40px);
  margin-top: clamp(20px, 2.6vw, 34px);
  padding: clamp(14px, 1.8vw, 20px) 0;
  border-top: 1px solid var(--c-border);
  border-bottom: 1px solid var(--c-border);
}
.focus-main {
  display: flex;
  flex-direction: column;
  gap: 8px;
  flex-shrink: 0;
}
.focus-label {
  color: var(--c-text-faint);
}
.focus-figure {
  display: flex;
  align-items: baseline;
  gap: 8px;
  margin: 0;
}
.focus-num {
  font-size: clamp(60px, 7vw, 96px);
  color: var(--c-primary);
}
.focus-unit {
  font-family: var(--font-display);
  font-size: 18px;
  color: var(--c-text-muted);
}
.focus-caption {
  margin: 0;
  font-size: 12px;
  letter-spacing: 0.1em;
  color: var(--c-text-faint);
}
.focus-list {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 0;
  padding: 0 0 4px;
  list-style: none;
}
.focus-list li {
  display: flex;
  align-items: baseline;
  gap: 8px;
  font-size: 12.5px;
  color: var(--c-text-muted);
}
.fl-key {
  min-width: 4.5em;
}
.fl-val {
  font-size: 19px;
  color: var(--c-text);
}
.fl-unit {
  font-size: 11px;
  color: var(--c-text-faint);
}

.task-actions {
  display: flex;
  flex-direction: column;
  gap: 14px;
  margin-top: clamp(18px, 2.2vw, 26px);
}
.primary-action {
  display: inline-flex;
  align-items: center;
  justify-content: space-between;
  gap: 30px;
  align-self: flex-start;
  min-width: 268px;
  min-height: 52px;
  padding: 14px 22px;
  border: 1px solid var(--c-primary-fill);
  border-radius: 2px;
  background: var(--c-primary-fill);
  color: var(--c-on-primary);
  font-size: 16px;
  font-weight: 600;
  letter-spacing: 0.04em;
  cursor: pointer;
  transition:
    transform var(--duration-fast) var(--ease-standard),
    box-shadow var(--duration-fast) var(--ease-standard),
    background-color var(--duration-fast) var(--ease-standard);
}
.primary-action:hover {
  transform: translateY(-2px);
  background: var(--c-primary-fill-hover);
  box-shadow: var(--shadow-md);
}
.primary-action:active {
  transform: translateY(0) scale(0.99);
}
.action-arrow {
  font-size: 20px;
  transition: transform var(--duration-fast) var(--ease-standard);
}
.primary-action:hover .action-arrow {
  transform: translateX(5px);
}
.mode-list {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 20px;
}
.mode-list button {
  padding: 5px 0;
  border: 0;
  border-bottom: 1px solid transparent;
  background: none;
  color: var(--c-text-muted);
  font-size: 13px;
  cursor: pointer;
  transition: color var(--duration-fast) var(--ease-standard), border-color var(--duration-fast) var(--ease-standard);
}
.mode-list button:hover {
  color: var(--c-primary);
  border-bottom-color: var(--c-primary);
}
.task-notice {
  margin: 14px 0 0;
  padding: 9px 12px;
  border-left: 2px solid var(--c-border);
  background: color-mix(in srgb, var(--c-surface) 70%, transparent);
  font-size: 11.5px;
  line-height: 1.7;
  color: var(--c-text-muted);
}
.task-notice.is-warn {
  border-left-color: var(--c-ochre);
  background: var(--c-ochre-soft);
  color: var(--c-text);
}

/* 款识：卷首右缘的竖排落款与朱印（不设照片，卷右即画） */
.frontis-sign {
  position: absolute;
  top: clamp(18px, 2.2vw, 30px);
  right: clamp(4px, 1vw, 16px);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  pointer-events: none;
}
.sign-text {
  padding: 12px 7px;
  border: 1px solid var(--c-border);
  background: color-mix(in srgb, var(--c-surface) 74%, transparent);
  color: var(--c-text-muted);
  font-family: var(--font-display);
  font-size: 13px;
  font-weight: 600;
  letter-spacing: 0.3em;
  writing-mode: vertical-rl;
  text-orientation: upright;
}
.sign-seal {
  display: grid;
  place-items: center;
  width: 38px;
  height: 38px;
  border-radius: 2px;
  background: var(--c-cinnabar);
  color: var(--c-on-accent);
  font-family: var(--font-display-latin);
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.06em;
  box-shadow: var(--shadow-sm);
  animation: anim-seal-drop var(--duration-slow) var(--ease-spring) both;
  animation-delay: 420ms;
}

/* ══ 章节通用 ══ */
.chapter {
  position: relative;
  padding-top: clamp(28px, 3.4vw, 46px);
}
.chapter-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  justify-content: space-between;
  gap: 12px 24px;
  margin-bottom: clamp(18px, 2.4vw, 28px);
  padding-bottom: 14px;
  border-bottom: 2px solid var(--c-text);
}
.chapter-folio {
  margin: 0 0 6px;
  font-size: 11px;
  font-weight: 600;
  letter-spacing: 0.2em;
  text-transform: uppercase;
  color: var(--c-text-faint);
}
.chapter-folio span {
  color: var(--c-cinnabar);
}
.chapter-title {
  margin: 0;
  font-family: var(--font-display);
  font-size: clamp(26px, 2.9vw, 34px);
  font-weight: 600;
  letter-spacing: 0.01em;
  line-height: 1.2;
  color: var(--c-text);
}
.chapter-desc {
  margin: 0;
  font-size: 13px;
  color: var(--c-text-muted);
}

/* ══ 卷一 · 备考计划 ══ */
.plan {
  display: grid;
  grid-template-columns: minmax(190px, 3fr) minmax(0, 9fr);
  gap: clamp(20px, 3vw, 44px);
}
.plan-fields {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding-right: clamp(16px, 2vw, 28px);
  border-right: 1px solid var(--ink-rule);
}
.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.field-label {
  font-size: 11.5px;
  letter-spacing: 0.12em;
  color: var(--c-text-faint);
}
.band-select {
  width: 100%;
}
.rest-hint {
  margin: 0;
  font-size: 12px;
  color: var(--c-text-muted);
}
.plan-body {
  min-width: 0;
}
.plan-figures {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: clamp(14px, 2vw, 28px);
  padding-bottom: 16px;
  border-bottom: 1px solid var(--ink-rule);
}
.figure {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding-left: 14px;
  border-left: 1px solid var(--ink-rule);
}
.figure strong {
  font-size: clamp(30px, 3.2vw, 40px);
}
.figure.is-empty strong {
  font-size: 22px;
  color: var(--c-text-faint);
}
.figure.is-primary strong {
  color: var(--c-primary);
}
.figure.is-over strong {
  color: var(--c-cinnabar);
}
.figure-label {
  font-size: 12px;
  letter-spacing: 0.06em;
  color: var(--c-text-faint);
}
.plan-status {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 10px 18px;
  padding-top: 14px;
  font-size: 12.5px;
  color: var(--c-text-muted);
}
.execution strong {
  font-size: 14px;
  color: var(--c-text);
}
.plan-empty {
  margin: 0 0 10px;
  font-size: 13.5px;
  line-height: 1.8;
  color: var(--c-text-muted);
}
.plan-verse {
  margin: 14px 0 0;
}

/* ══ 卷三 · 学记 ══ */
.chronicle-grid {
  display: grid;
  grid-template-columns: minmax(0, 7fr) minmax(0, 5fr);
  gap: clamp(20px, 2.8vw, 44px);
}

/* ══ 页脚 ══ */
.colophon {
  display: flex;
  align-items: center;
  gap: 12px;
  margin: clamp(22px, 2.4vw, 30px) 0 0;
  padding-top: 16px;
  border-top: 1px solid var(--ink-rule);
  font-size: 12px;
  color: var(--c-text-faint);
}
.colophon-mark {
  flex: 0 0 28px;
  height: 1px;
  background: var(--c-text-faint);
}

/* ══ 响应式 ══ */
@media (max-width: 1023px) {
  .frontis {
    max-width: none;
    padding: 0;
  }
  .frontis::before {
    inset: -20% -30% -12% -20%;
    /* 用绢面语义色做留白晕，深色主题下自动转为夜绢色，不会变成刺眼的浅色块 */
    background: radial-gradient(
      80% 60% at 40% 30%,
      color-mix(in srgb, var(--c-surface) 92%, transparent),
      color-mix(in srgb, var(--c-surface) 0%, transparent) 76%
    );
  }
  .frontis-plate {
    position: static;
    width: 100%;
    max-width: 260px;
    margin-top: 22px;
  }
  .plan {
    grid-template-columns: minmax(0, 1fr);
    gap: 18px;
  }
  .plan-fields {
    flex-direction: row;
    flex-wrap: wrap;
    align-items: flex-end;
    gap: 14px 22px;
    padding-right: 0;
    padding-bottom: 16px;
    border-right: 0;
    border-bottom: 1px solid var(--ink-rule);
  }
  .band-select {
    width: 92px;
  }
  .chronicle-grid {
    grid-template-columns: minmax(0, 1fr);
    gap: 28px;
  }
}

@media (max-width: 640px) {
  .display-cn {
    font-size: 42px;
  }
  .display-lede {
    font-size: 14px;
  }
  .focus {
    flex-direction: column;
    align-items: flex-start;
    gap: 16px;
  }
  .focus-num {
    font-size: 62px;
  }
  .primary-action {
    min-width: 100%;
  }
  .mode-list {
    gap: 4px 16px;
  }
  .plan-figures {
    gap: 10px;
  }
  .figure strong {
    font-size: 28px;
  }
  .figure {
    padding-left: 10px;
  }
  .chapter-title {
    font-size: 25px;
  }
  .chapter-desc {
    font-size: 12px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .primary-action,
  .primary-action:hover,
  .action-arrow,
  .primary-action:hover .action-arrow,
  .frontis-plate,
  .frontis-plate-photo img {
    transition: none;
    animation: none;
    transform: none;
  }
}
</style>
