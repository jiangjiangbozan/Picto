<script setup lang="ts">
/**
 * @description 完整复习历史（PRD 6.1）：按评分时间倒序分页浏览全部复习记录，50 条/页。
 * 数据来自 studyService.listReviewLogsPage；单词链接进入词条详情，可继续查看单词语境。
 * 分页用 el-pagination（PRD 17 章：分页固定在表格下方）。
 */
import { ElButton, ElEmpty, ElPagination, ElSkeleton, ElTag } from 'element-plus'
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

async function onPageChange(next: number): Promise<void> {
  page.value = next
  await load()
}

onMounted(load)
</script>

<template>
  <div class="flex flex-col gap-6">
    <div class="flex items-center justify-between">
      <h1 class="text-xl font-bold">复习历史</h1>
      <RouterLink to="/stats" class="no-underline">
        <el-button link type="primary">返回统计</el-button>
      </RouterLink>
    </div>

    <p class="text-sm text-muted">
      共 {{ total }} 条复习记录，按评分时间倒序，每页 {{ PAGE_SIZE }} 条。
    </p>

    <p v-if="errorMessage" class="text-sm text-danger">{{ errorMessage }}</p>

    <el-skeleton v-if="loading" :rows="5" animated />
    <el-empty v-else-if="logs.length === 0" description="还没有复习记录" />

    <ul v-else class="divide-y divide-border rounded-2xl border border-border bg-surface px-5 text-sm">
      <li v-for="log in logs" :key="log.id" class="flex flex-wrap items-center gap-3 py-2">
        <el-tag size="small" effect="plain">{{ GRADE_LABELS[log.grade] }}</el-tag>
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

    <div v-if="logs.length > 0" class="flex justify-center">
      <el-pagination
        v-model:current-page="page"
        :page-size="PAGE_SIZE"
        :total="total"
        layout="prev, pager, next, total"
        background
        @current-change="onPageChange"
      />
    </div>
  </div>
</template>
