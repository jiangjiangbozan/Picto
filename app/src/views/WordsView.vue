<script setup lang="ts">
/**
 * @description 词包浏览页（PRD 3.1 P0「原创词包与词条详情」）：按词群分组列出词条，
 * 展示学习状态徽标；点击进入词条详情。组件不直连数据库，卡片状态经 service 取。
 * 词群折叠默认展开第一组（扩展词库 2000+ 规模避免长列表），用 el-collapse 呈现。
 * 顶部搜索框支持单词 / 变体 / 释义 / 词性 / 词群标题检索，命中后切换为相关度排序的平铺列表。
 */
import { Search } from '@element-plus/icons-vue'
import { ElButton, ElCollapse, ElCollapseItem, ElEmpty, ElInput, ElTag } from 'element-plus'
import { computed, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { highlightSegments, searchEntries, type SearchableEntry } from '@/core/wordSearch'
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
const groupTitleById = new Map(pack.groups.map((group) => [group.id, group.title]))
const searchItems: SearchableEntry[] = pack.entries.map((entry) => ({
  entry,
  groupTitle: groupTitleById.get(entry.groupId) ?? '',
}))

const cardsByEntry = ref(new Map<string, Card>())
const activeGroups = ref<string[]>([])
const query = ref('')

/** 查询非空即进入搜索结果模式；纯空白按未搜索处理（与 searchEntries 同口径）。 */
const searching = computed(() => query.value.trim() !== '')
const hits = computed(() => searchEntries(searchItems, query.value))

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

/** 高亮切片交给纯函数，模板只负责渲染，避免 v-html。 */
function highlight(text: string, keyword: string) {
  return highlightSegments(text, keyword)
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
      {{ pack.title }} · {{ pack.entries.length }} 词 · 支持单词 / 释义 / 词性 / 词群搜索 · 内容为 AI 生成草稿，正在人工审核中
    </p>

    <el-input
      v-model="query"
      size="large"
      clearable
      :prefix-icon="Search"
      placeholder="搜索单词、释义、词性或词群，如 drought / 干旱"
      aria-label="搜索词条"
      @keydown.esc="query = ''"
    />

    <!-- 有查询词：平铺结果按相关度排序，命中的文本高亮。 -->
    <template v-if="searching">
      <p class="text-sm text-muted">
        <template v-if="hits.length > 0">找到 {{ hits.length }} 个匹配，按相关度排序</template>
        <template v-else>没有匹配的词条</template>
      </p>

      <ul
        v-if="hits.length > 0"
        class="divide-y divide-border overflow-hidden rounded-2xl border border-border bg-surface"
      >
        <li v-for="hit in hits" :key="hit.entry.id">
          <RouterLink
            :to="`/word/${hit.entry.id}`"
            class="flex items-center justify-between gap-3 px-4 py-2.5 text-sm no-underline transition-colors duration-200 hover:bg-surface-muted"
          >
            <span class="flex min-w-0 flex-col gap-0.5">
              <span class="flex items-baseline gap-2">
                <strong class="text-text">
                  <template v-for="(segment, index) in highlight(hit.entry.lemma, query)" :key="`lemma-${index}`">
                    <span v-if="segment.hit" class="rounded bg-primary-soft px-0.5 text-primary">{{ segment.text }}</span>
                    <template v-else>{{ segment.text }}</template>
                  </template>
                </strong>
                <span class="text-xs text-muted">{{ hit.entry.pos }}</span>
              </span>
              <span class="truncate text-xs text-muted">
                <template v-for="(segment, index) in highlight(hit.entry.meaningZh, query)" :key="`meaning-${index}`">
                  <span v-if="segment.hit" class="rounded bg-primary-soft px-0.5 text-primary">{{ segment.text }}</span>
                  <template v-else>{{ segment.text }}</template>
                </template>
              </span>
            </span>
            <span class="flex shrink-0 items-center gap-2">
              <span class="text-xs text-muted">{{ hit.groupTitle }}</span>
              <el-tag size="small" effect="plain">{{ stateLabel(hit.entry.id) }}</el-tag>
            </span>
          </RouterLink>
        </li>
      </ul>

      <el-empty v-else description="换个关键词试试：支持中文释义与词群名，如「干旱」「气候」" />
    </template>

    <!-- 无查询词：按词群折叠浏览（扩展词库规模大，默认收起，按需展开）。 -->
    <el-collapse v-else v-model="activeGroups">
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
