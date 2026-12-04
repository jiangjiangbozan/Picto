<script setup lang="ts">
// 词包内容人工审核页（PRD 5.4）：待审核列表 + 通过/驳回 + 统计 + 导出决定。
// 审核决定只改本地状态；回写词包静态文件需导出 JSON 后运行 npm run apply-reviews。
import { computed, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import type { Entry } from '@/models/word-pack'
import type { WordReview } from '@/models/learning'
import { getPack } from '@/packs/environment-60'
import { qualityService, type ReviewStats } from '@/services/qualityService'

type Filter = 'pending' | 'accepted' | 'rejected'

const pack = getPack()
const stats = ref<ReviewStats | null>(null)
const reviews = ref(new Map<string, WordReview>())
const filter = ref<Filter>('pending')
const pageSize = 50
const visibleCount = ref(pageSize)
const busyEntryId = ref('')
const errorMessage = ref('')

const entries = computed<Entry[]>(() => pack.entries)
const statusText = computed<Record<Filter, string>>(() => ({
  pending: `待审核（${stats.value?.pending ?? 0}）`,
  accepted: `已通过（${stats.value?.accepted ?? 0}）`,
  rejected: `已驳回（${stats.value?.rejected ?? 0}）`,
}))

/** 列表口径：待审核=pack 仍 unreviewed 且本地无决定；已通过/已驳回=本地决定为准。 */
const matching = computed(() =>
  entries.value.filter((entry) => {
    const decision = reviews.value.get(entry.id)
    if (filter.value === 'pending') return !decision && entry.qualityStatus === 'unreviewed'
    return decision?.status === filter.value
  }),
)
const listedEntries = computed(() => matching.value.slice(0, visibleCount.value))

function onFilterChange(value: Filter): void {
  filter.value = value
  visibleCount.value = pageSize
}

function loadMore(): void {
  visibleCount.value += pageSize
}

async function onReview(entry: Entry, status: 'accepted' | 'rejected'): Promise<void> {
  busyEntryId.value = entry.id
  errorMessage.value = ''
  try {
    await qualityService.review(entry.id, status)
    await refresh()
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : String(error)
  } finally {
    busyEntryId.value = ''
  }
}

async function refresh(): Promise<void> {
  const [nextStats, nextReviews] = await Promise.all([qualityService.getStats(), qualityService.listReviews()])
  stats.value = nextStats
  reviews.value = new Map(nextReviews.map((review) => [review.entryId, review]))
}

function onExport(): void {
  qualityService.exportDecisions().then((payload) => {
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `picto-reviews-${Date.now()}.json`
    anchor.click()
    URL.revokeObjectURL(url)
  })
}

onMounted(refresh)
</script>

<template>
  <div class="flex flex-col gap-6">
    <div class="flex items-center justify-between">
      <h1 class="text-xl font-bold">词包内容审核</h1>
      <RouterLink to="/" class="text-sm text-muted underline-offset-4 hover:underline">返回首页</RouterLink>
    </div>

    <section v-if="stats" class="rounded-2xl border border-border bg-surface p-5 text-sm">
      <div class="flex flex-wrap items-center gap-4">
        <p class="text-text">
          共 {{ stats.total }} 词 · 待审核 <strong>{{ stats.pending }}</strong> · 已通过
          <strong>{{ stats.accepted }}</strong> · 已驳回 <strong>{{ stats.rejected }}</strong>
        </p>
        <button
          type="button"
          class="ml-auto rounded-lg border border-border bg-surface-muted px-4 py-2 text-sm text-text transition-colors duration-200 hover:border-primary"
          @click="onExport"
        >
          导出审核决定
        </button>
      </div>
      <p class="mt-3 text-muted">
        审核决定保存在本机。导出 JSON 后，在项目内运行 <code>npm run apply-reviews -- 文件名.json</code>
        即可把质量状态回写进词包文件。
      </p>
    </section>

    <div class="flex gap-2">
      <button
        v-for="item in (['pending', 'accepted', 'rejected'] as Filter[])"
        :key="item"
        type="button"
        class="rounded-lg border px-4 py-2 text-sm transition-colors duration-200"
        :class="filter === item ? 'border-primary bg-primary-soft text-primary' : 'border-border bg-surface-muted text-text hover:border-primary'"
        @click="onFilterChange(item)"
      >
        {{ statusText[item] }}
      </button>
    </div>

    <p v-if="errorMessage" class="text-sm text-danger">{{ errorMessage }}</p>

    <ul class="space-y-3">
      <li v-for="entry in listedEntries" :key="entry.id" class="rounded-2xl border border-border bg-surface p-4 text-sm">
        <div class="mb-1 flex items-baseline gap-2">
          <span class="text-base font-bold text-text">{{ entry.lemma }}</span>
          <span class="text-muted">{{ entry.phonetic?.uk ?? entry.phonetic?.us }}</span>
          <span class="text-muted">{{ entry.pos }}</span>
        </div>
        <p class="mb-1 font-semibold text-text">{{ entry.meaningZh }}</p>
        <p v-if="entry.example" class="italic text-muted">{{ entry.example }}</p>
        <p v-if="entry.exampleZh" class="mb-3 text-muted">{{ entry.exampleZh }}</p>
        <div v-if="filter === 'pending'" class="flex gap-2">
          <button
            type="button"
            class="rounded-lg border border-success bg-surface-muted px-4 py-1.5 text-xs text-success transition-colors duration-200 hover:border-success"
            :disabled="busyEntryId === entry.id"
            @click="onReview(entry, 'accepted')"
          >
            通过
          </button>
          <button
            type="button"
            class="rounded-lg border border-danger bg-surface-muted px-4 py-1.5 text-xs text-danger transition-colors duration-200 hover:border-danger"
            :disabled="busyEntryId === entry.id"
            @click="onReview(entry, 'rejected')"
          >
            驳回
          </button>
        </div>
      </li>
    </ul>

    <p v-if="listedEntries.length === 0" class="text-sm text-muted">
      该分类下暂无词条。
    </p>
    <div v-else-if="matching.length > visibleCount" class="text-center">
      <button
        type="button"
        class="rounded-lg border border-border bg-surface-muted px-4 py-2 text-sm text-text transition-colors duration-200 hover:border-primary"
        @click="loadMore"
      >
        加载更多
      </button>
    </div>
  </div>
</template>
