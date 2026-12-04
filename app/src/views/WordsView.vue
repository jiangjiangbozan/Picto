<script setup lang="ts">
/**
 * @description 词包浏览页（PRD 3.1 P0「原创词包与词条详情」）：按词群分组列出词条，
 * 展示学习状态徽标；点击进入词条详情。组件不直连数据库，卡片状态经 service 取。
 * 词群折叠默认展开第一组（扩展词库 2000+ 规模避免长列表），用 el-collapse 呈现。
 */
import { ElButton, ElCollapse, ElCollapseItem, ElTag } from 'element-plus'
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
const activeGroups = ref<string[]>([])

onMounted(async () => {
  cardsByEntry.value = await studyService.getCardsByEntryIds(pack.entries.map((entry) => entry.id))
  activeGroups.value = pack.groups.length > 0 ? [pack.groups[0]!.id] : []
})

function stateLabel(entryId: string): string {
  const card = cardsByEntry.value.get(entryId)
  return card ? STATE_LABELS[card.state] : '未学习'
}

function groupCount(groupId: string): number {
  return pack.entries.filter((item) => item.groupId === groupId).length
}
</script>

<template>
  <div class="flex flex-col gap-6">
    <div class="flex items-center justify-between">
      <h1 class="text-xl font-bold">词包浏览</h1>
      <RouterLink to="/" class="no-underline">
        <el-button link type="primary">返回首页</el-button>
      </RouterLink>
    </div>

    <p class="text-sm text-muted">
      {{ pack.title }} · {{ pack.entries.length }} 词 · 内容为 AI 生成草稿，正在人工审核中
    </p>

    <!-- 词群折叠展示：扩展词库规模大（2000+），默认收起，按需展开。 -->
    <el-collapse v-model="activeGroups">
      <el-collapse-item
        v-for="group in pack.groups"
        :key="group.id"
        :name="group.id"
        class="rounded-2xl border border-border bg-surface px-5 py-1"
      >
        <template #title>
          <span class="text-base font-semibold text-text">{{ group.title }}</span>
          <span class="ml-2 text-sm font-normal text-muted">{{ groupCount(group.id) }} 词</span>
        </template>
        <ul class="divide-y divide-border">
          <li v-for="entry in pack.entries.filter((item) => item.groupId === group.id)" :key="entry.id">
            <RouterLink
              :to="`/word/${entry.id}`"
              class="flex items-center justify-between gap-3 px-1 py-2.5 text-sm no-underline transition-colors duration-200 hover:bg-surface-muted"
            >
              <span class="flex items-baseline gap-2">
                <strong class="text-text">{{ entry.lemma }}</strong>
                <span class="text-muted">{{ entry.meaningZh }}</span>
              </span>
              <el-tag size="small" effect="plain">{{ stateLabel(entry.id) }}</el-tag>
            </RouterLink>
          </li>
        </ul>
      </el-collapse-item>
    </el-collapse>
  </div>
</template>
