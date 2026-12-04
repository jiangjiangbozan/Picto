<script setup lang="ts">
/**
 * @description 完整复习历史（PRD 6.1）：按评分时间倒序分页浏览全部复习记录，50 条/页。
 * 数据来自 studyService.listReviewLogsPage；单词链接进入词条详情，可继续查看单词语境。
 */
import { onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import type { Grade, ReviewLog } from '@/models/learning'
import { getEntry } from '@/packs/environment-60'
import { studyService } from '@/services/studyService'
import { formatClock, formatMonthDay } from '@/utils/datetime'

const GRADE_LABELS: Record<Grade, string> = { 1: '忘记', 2: '认识', 3: '秒懂' }
const PAGE_SIZE = 50

const logs = ref<ReviewLog[]>([])
const total = ref(0)
const page = ref(1)
const loading = ref(false)
const errorMessage = ref('')

const totalPages = () => Math.max(1, Math.ceil(total.value / PAGE_SIZE))

function lemmaOf(entryId: string): string {
  return getEntry(entryId)?.lemma ?? entryId
}

async function load(): Promise<void> {
  loading.value = true
  errorMessage.value = ''
  try {
    const [rows, count] = await Promise.all([
      studyService.listReviewLogsPage((page.value - 1) * PAGE_SIZE, PAGE_SIZE),
      studyService.getTotalReviewCount(),
    ])
    logs.value = rows
    total.value = count
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : String(error)
  } finally {
    loading.value = false
  }
}

function goTo(next: number): void {
  const bounded = Math.min(Math.max(1, next), totalPages())
  if (bounded === page.value) return
  page.value = bounded
  load()
}

onMounted(load)
</script>

<template>
  <div class="flex flex-col gap-6">
    <div class="flex items-center justify-between">
      <h1 class="text-xl font-bold">复习历史</h1>
      <RouterLink to="/stats" class="text-sm text-muted underline-offset-4 hover:underline">返回统计</RouterLink>
    </div>

    <p class="text-sm text-muted">
      共 {{ total }} 条复习记录，按评分时间倒序，每页 {{ PAGE_SIZE }} 条。
    </p>

    <p v-if="errorMessage" class="text-sm text-danger">{{ errorMessage }}</p>
    <p v-else-if="loading" class="text-sm text-muted">加载中……</p>
    <p v-else-if="logs.length === 0" class="text-sm text-muted">还没有复习记录。</p>

    <ul v-else class="divide-y divide-border rounded-2xl border border-border bg-surface px-5 text-sm">
      <li v-for="log in logs" :key="log.id" class="flex flex-wrap items-center gap-3 py-2">
        <span class="w-14 rounded-full bg-surface-muted px-2 py-0.5 text-center text-xs text-text">
          {{ GRADE_LABELS[log.grade] }}
        </span>
        <RouterLink
          :to="`/word/${log.entryId}`"
          class="font-semibold text-text underline-offset-4 hover:underline"
        >
          {{ lemmaOf(log.entryId) }}
        </RouterLink>
        <span class="text-muted">
          {{ formatMonthDay(log.reviewedAt) }} {{ formatClock(log.reviewedAt) }}
        </span>
        <span class="ml-auto text-xs text-muted">下次 {{ formatMonthDay(log.nextDueAt) }}</span>
      </li>
    </ul>

    <div v-if="logs.length > 0" class="flex items-center justify-center gap-3">
      <button
        type="button"
        class="rounded-lg border border-border bg-surface-muted px-4 py-2 text-sm text-text transition-colors duration-200 hover:border-primary disabled:cursor-not-allowed disabled:opacity-50"
        :disabled="page <= 1"
        @click="goTo(page - 1)"
      >
        上一页
      </button>
      <span class="text-sm text-muted">第 {{ page }} / {{ totalPages() }} 页</span>
      <button
        type="button"
        class="rounded-lg border border-border bg-surface-muted px-4 py-2 text-sm text-text transition-colors duration-200 hover:border-primary disabled:cursor-not-allowed disabled:opacity-50"
        :disabled="page >= totalPages()"
        @click="goTo(page + 1)"
      >
        下一页
      </button>
    </div>
  </div>
</template>
