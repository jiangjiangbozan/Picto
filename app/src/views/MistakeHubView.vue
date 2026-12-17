<script setup lang="ts">
// 跨模块错题入口（P3）：不新增统一错题表，只把已有模块的错题/薄弱数据汇总成一张“今天该练什么”的卡片墙。
// 各模块仍以自己的页面为权威，这里只做只读汇总与跳转，避免把五套判分口径强行合并成一张表。
import { computed, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { ElTag } from 'element-plus'
import { collectWrongItems, summarizeWrong } from '@/core/examWrong'
import { examService } from '@/services/examService'
import { dictationService } from '@/services/dictationService'
import { recallService } from '@/services/recallService'
import { synonymService } from '@/services/synonymService'
import { typingService } from '@/services/typingService'

interface SourceCard {
  to: string
  title: string
  count: number
  unit: string
  hint: string
  tone: 'danger' | 'warning' | 'info'
}

const loading = ref(true)
const error = ref('')
const examCount = ref(0)
const examModules = ref<string[]>([])
const dictationWrong = ref(0)
const recallMissed = ref(0)
const synonymWrong = ref(0)
const typingErrors = ref<string[]>([])
const typedTotal = ref(0)

const cards = computed<SourceCard[]>(() => [
  {
    to: '/exam/wrong',
    title: '机考错题',
    count: examCount.value,
    unit: '道',
    hint: examModules.value.length > 0 ? examModules.value.join(' · ') : '最近 200 次作答里没有错题',
    tone: 'danger',
  },
  {
    to: '/dictation',
    title: '听写错词',
    count: dictationWrong.value,
    unit: '个',
    hint: '按词条历史正确率统计，低于 100% 即计入',
    tone: 'warning',
  },
  {
    to: '/recall',
    title: '回忆未答',
    count: recallMissed.value,
    unit: '次',
    hint: '24 小时 / 7 天回忆检查中没 recalled 的记录',
    tone: 'warning',
  },
  {
    to: '/synonym',
    title: '同义替换错题',
    count: synonymWrong.value,
    unit: '次',
    hint: '最近 200 条练习记录里的答错次数',
    tone: 'info',
  },
  {
    to: '/typing',
    title: '打字常错字符',
    count: typingErrors.value.length,
    unit: '类',
    hint: typingErrors.value.length > 0
      ? typingErrors.value.join(' / ')
      : typedTotal.value > 0 ? '已有练习，但没有记录到错字' : '还没有打字练习记录',
    tone: 'info',
  },
])

onMounted(async () => {
  try {
    const [examPage, dictationStats, recallStats, synonymLogs, typingTotals] = await Promise.all([
      examService.listAttemptsPage(0, 200),
      dictationService.getEntryStats(),
      recallService.getStats(),
      synonymService.listRecent(200),
      typingService.getTotals(),
    ])
    const wrong = collectWrongItems(examPage.items)
    examCount.value = wrong.length
    examModules.value = summarizeWrong(wrong).map((group) => group.label)
    dictationWrong.value = [...dictationStats.values()].filter((row) => row.total > 0 && row.accuracy < 1).length
    recallMissed.value = (recallStats['24h'].total - recallStats['24h'].recalled)
      + (recallStats['7d'].total - recallStats['7d'].recalled)
    synonymWrong.value = synonymLogs.filter((log) => !log.correct).length
    typingErrors.value = typingTotals.topErrors.map((item) => `「${item.char === ' ' ? '空格' : item.char}」${item.count} 次`)
    typedTotal.value = typingTotals.total
  } catch (err: unknown) {
    error.value = err instanceof Error ? err.message : '错题汇总加载失败'
  } finally {
    loading.value = false
  }
})
</script>

<template>
  <div class="space-y-4 pb-8">
    <div>
      <RouterLink to="/" class="text-sm text-primary no-underline hover:underline">← 返回首页</RouterLink>
      <h1 class="mt-1 text-xl font-semibold text-text">错题与薄弱项</h1>
      <p class="mt-1 text-sm text-muted">
        把机考、听写、回忆、同义替换和打字五个入口的错题汇总到一页；各模块的判分口径保持独立，不做虚假的统一分数。
      </p>
    </div>

    <p v-if="loading" class="text-sm text-muted">正在汇总…</p>
    <p v-else-if="error" class="rounded-card border border-border bg-surface p-4 text-sm text-danger">{{ error }}</p>
    <template v-else>
      <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <RouterLink
          v-for="card in cards"
          :key="card.to"
          :to="card.to"
          class="group rounded-card border border-border bg-surface p-4 no-underline shadow-card transition-colors hover:border-primary"
        >
          <div class="flex items-start justify-between gap-2">
            <p class="text-sm font-semibold text-text">{{ card.title }}</p>
            <ElTag size="small" :type="card.tone" effect="light">{{ card.unit }}</ElTag>
          </div>
          <p class="mt-2 text-2xl font-bold tabular-nums text-text">{{ card.count }}</p>
          <p class="mt-1 text-xs leading-5 text-muted">{{ card.hint }}</p>
          <p class="mt-2 text-xs text-primary opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100">去练习 →</p>
        </RouterLink>
      </div>

      <p class="rounded-card bg-surface-muted p-3 text-xs leading-5 text-muted">
        说明：机考只汇总最近 200 次作答的逐题快照；同义替换只有最近 200 条记录。更早的数据仍在各模块自己的历史里。
      </p>
    </template>
  </div>
</template>
