<script setup lang="ts">
/**
 * @description 词包浏览页（PRD 3.1 P0「原创词包与词条详情」）：按词群分组列出 60 词，
 * 展示学习状态徽标；点击进入词条详情。组件不直连数据库，卡片状态经 service 取。
 */
import { onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import type { Card, CardState } from '@/models/learning'
import { getPack } from '@/packs/environment-60'
import { studyService } from '@/services/studyService'

const STATE_LABELS: Record<CardState, string> = {
  new: '新词',
  learning: '学习中',
  review: '复习中',
  suspended: '已挂起',
}

const pack = getPack()
const cardsByEntry = ref(new Map<string, Card>())

onMounted(async () => {
  cardsByEntry.value = await studyService.getCardsByEntryIds(pack.entries.map((entry) => entry.id))
})

function stateLabel(entryId: string): string {
  const card = cardsByEntry.value.get(entryId)
  return card ? STATE_LABELS[card.state] : '未学习'
}
</script>

<template>
  <div class="flex flex-col gap-6">
    <div class="flex items-center justify-between">
      <h1 class="text-xl font-bold">词包浏览</h1>
      <RouterLink to="/" class="text-sm text-muted underline-offset-4 hover:underline">返回首页</RouterLink>
    </div>

    <p class="text-sm text-muted">
      {{ pack.title }} · {{ pack.entries.length }} 词 · 内容为 AI 生成草稿，正在人工审核中
    </p>

    <!-- 词群折叠展示：扩展词库规模大（2000+），默认收起，按需展开。 -->
    <details
      v-for="(group, index) in pack.groups"
      :key="group.id"
      class="group rounded-2xl border border-border bg-surface p-5"
      :open="index === 0"
    >
      <summary class="cursor-pointer list-none text-base font-semibold">
        <span class="mr-2">{{ group.title }}</span>
        <span class="text-sm font-normal text-muted">
          {{ pack.entries.filter((item) => item.groupId === group.id).length }} 词
        </span>
      </summary>
      <ul class="mt-3 divide-y divide-border">
        <li v-for="entry in pack.entries.filter((item) => item.groupId === group.id)" :key="entry.id">
          <RouterLink
            :to="`/word/${entry.id}`"
            class="flex items-center justify-between gap-3 px-1 py-2.5 text-sm no-underline transition-colors duration-200 hover:bg-surface-muted"
          >
            <span class="flex items-baseline gap-2">
              <strong class="text-text">{{ entry.lemma }}</strong>
              <span class="text-muted">{{ entry.meaningZh }}</span>
            </span>
            <span class="shrink-0 rounded-full bg-surface-muted px-2 py-0.5 text-xs text-muted">
              {{ stateLabel(entry.id) }}
            </span>
          </RouterLink>
        </li>
      </ul>
    </details>
  </div>
</template>
