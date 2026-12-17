<script setup lang="ts">
// 错题本（/exam/wrong）：汇总每次交卷快照里做错的客观题，支持按分项/套题筛选、
// 一键生成错题重练卷、把填空答案收进生词本。
// 同一题以最近一次作答为准：上次错、这次对了，会自动从列表里消失。
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElButton, ElEmpty, ElMessage, ElMessageBox, ElOption, ElSelect, ElTag } from 'element-plus'
import type { ExamAttempt, ExamModule, ExamPaperRecord } from '@/models/exam'
import type { DrillListItem } from '@/services/examService'
import { EXAM_KIND_LABELS, EXAM_MODULE_LABELS } from '@/core/exam'
import { matchEntryByLemma } from '@/core/notebook'
import { accuracyByKind, collectWrongItems, summarizeWrong } from '@/core/examWrong'
import { allEntries } from '@/services/entryCatalog'
import { examService } from '@/services/examService'
import { notebookService } from '@/services/notebookService'
import { ensurePack } from '@/packs/environment-60'
import { formatMonthDay } from '@/utils/datetime'

const router = useRouter()
const loading = ref(true)
const loadingMore = ref(false)
const hasMoreAttempts = ref(false)
const attempts = ref<ExamAttempt[]>([])
const moduleFilter = ref<'all' | ExamModule>('all')
const paperFilter = ref('')
const creating = ref(false)
const planning = ref(false)

const wrongItems = computed(() => collectWrongItems(attempts.value))
const moduleGroups = computed(() => summarizeWrong(wrongItems.value))
const paperOptions = computed(() => {
  const seen = new Map<string, string>()
  for (const item of wrongItems.value) seen.set(item.paperId, item.paperTitle)
  return [...seen.entries()].map(([paperId, title]) => ({ paperId, title }))
})
const filtered = computed(() =>
  wrongItems.value.filter(
    (item) =>
      (moduleFilter.value === 'all' || item.module === moduleFilter.value) &&
      (paperFilter.value === '' || item.paperId === paperFilter.value),
  ),
)
const kindAccuracy = computed(() => accuracyByKind(attempts.value).filter((row) => row.accuracy < 80))

async function load(): Promise<void> {
  loading.value = true
  try {
    const page = await examService.listAttemptsPage(0, 60)
    attempts.value = page.items
    hasMoreAttempts.value = page.hasMore
  } finally {
    loading.value = false
  }
}

/** 加载更早的作答：追加后 collectWrongItems 仍按提交时间倒序判定「同一题最近一次」。 */
async function loadMoreAttempts(): Promise<void> {
  if (loadingMore.value || !hasMoreAttempts.value) return
  loadingMore.value = true
  try {
    const page = await examService.listAttemptsPage(attempts.value.length, 60)
    attempts.value = [...attempts.value, ...page.items]
    hasMoreAttempts.value = page.hasMore
  } finally {
    loadingMore.value = false
  }
}

async function addToNotebook(answer: string): Promise<void> {
  if (!answer.trim()) return
  // 机考路由不预载词包（D50）：入生词本要匹配词条，动作内显式加载。
  // 词包分片可能因网络或缓存失效加载失败，必须给出可见反馈，不能吞掉异常。
  try {
    await ensurePack()
  } catch (error) {
    ElMessage.error(`词包加载失败，暂不能匹配词条：${error instanceof Error ? error.message : String(error)}`)
    return
  }
  await notebookService.add({ originalText: answer, source: 'exam' })
  ElMessage.success(`已加入生词本：${answer}`)
}

/**
 * 把当前筛选下的错题答案批量变成复习任务：
 * 只有能在词包 ∪ 词书里精确命中的词才处理（选择题答案是字母，命中不了，会自然跳过）。
 * 幂等：已在生词本的会复用，已在复习计划的不会重复建卡。
 */
async function addWrongWordsToPlan(): Promise<void> {
  try {
    await ensurePack()
  } catch (error) {
    ElMessage.error(`词包加载失败，暂不能匹配词条：${error instanceof Error ? error.message : String(error)}`)
    return
  }
  const candidates = new Set<string>()
  for (const item of filtered.value) {
    const text = (item.accepted[0] ?? item.response).trim()
    if (text) candidates.add(text)
  }
  const matched = new Map<string, string>()
  for (const text of candidates) {
    const entry = matchEntryByLemma(allEntries(), text)
    if (entry) matched.set(entry.id, entry.lemma)
  }
  if (matched.size === 0) {
    ElMessage.warning('这些错题的答案不是词包里的单词，没有可加入复习的词条')
    return
  }
  planning.value = true
  let planned = 0
  try {
    for (const [entryId, lemma] of matched) {
      await notebookService.add({ originalText: lemma, source: 'exam' })
      const alreadyPlanned = await notebookService.isInStudyPlan(entryId)
      if (!alreadyPlanned) {
        await notebookService.addToStudyPlan(entryId)
        planned += 1
      }
    }
    ElMessage.success(
      planned === 0
        ? `命中 ${matched.size} 个词，但都已在复习计划里`
        : `已把 ${planned} 个错题词加入复习计划（共命中 ${matched.size} 个）`,
    )
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '加入复习计划失败')
  } finally {
    planning.value = false
  }
}

async function createDrill(): Promise<void> {
  const paperId = paperFilter.value
  if (!paperId) {
    ElMessage.warning('先在右侧选择一套题，错题重练卷一次只针对一套题')
    return
  }
  const ids = filtered.value.map((item) => item.questionId)
  if (ids.length === 0) return
  creating.value = true
  try {
    const title = `${paperOptions.value.find((option) => option.paperId === paperId)?.title ?? '套题'} · 错题重练`
    const drill = await examService.createDrillPaper(paperId, ids, title)
    await router.push(`/exam/run/${drill.paperId}`)
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '生成重练卷失败')
  } finally {
    creating.value = false
  }
}

onMounted(() => {
  void load()
})

// ---- 重练卷队列管理（P5）：错题卷与慢题卷并存（保留最近 3 份），这里集中查看/作答/删除 ----
const drills = ref<DrillListItem[]>([])
const drillsLoading = ref(false)

async function loadDrills(): Promise<void> {
  drillsLoading.value = true
  try {
    drills.value = await examService.listDrills()
  } finally {
    drillsLoading.value = false
  }
}

async function removeDrill(paper: ExamPaperRecord): Promise<void> {
  try {
    await ElMessageBox.confirm(`删除重练卷「${paper.paper.title}」？其作答记录也会一并删除。`, '删除重练卷', {
      type: 'warning',
      confirmButtonText: '删除',
      cancelButtonText: '取消',
    })
  } catch {
    return
  }
  await examService.removeDrill(paper.paperId)
  ElMessage.success('重练卷已删除')
  await loadDrills()
}

onMounted(() => {
  void loadDrills()
})
</script>

<template>
  <div class="space-y-4 pb-8">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <ElButton text size="small" @click="router.push('/exam')">返回套题列表</ElButton>
        <h1 class="text-lg font-semibold text-text">错题本</h1>
        <p class="mt-1 text-xs text-muted">取自每次交卷的逐题快照；同一题按最近一次作答判定。</p>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <ElSelect v-model="moduleFilter" size="small" class="w-28">
          <ElOption label="全部分项" value="all" />
          <ElOption v-for="group in moduleGroups" :key="group.module" :label="group.label" :value="group.module" />
        </ElSelect>
        <ElSelect v-model="paperFilter" size="small" class="w-56" placeholder="选择套题（重练用）">
          <ElOption label="全部套题" value="" />
          <ElOption v-for="option in paperOptions" :key="option.paperId" :label="option.title" :value="option.paperId" />
        </ElSelect>
        <ElButton type="primary" size="small" :loading="creating" :disabled="!paperFilter || filtered.length === 0" @click="createDrill">
          重练这 {{ filtered.length }} 题
        </ElButton>
        <ElButton
          size="small"
          :loading="planning"
          :disabled="filtered.length === 0"
          @click="addWrongWordsToPlan"
        >
          错题词加入复习
        </ElButton>
      </div>
    </div>

    <!-- 重练卷队列：错题卷与慢题卷并存（保留最近 3 份），可继续作答或手动删除 -->
    <section v-if="drills.length > 0" class="rounded-card border border-border bg-surface p-4">
      <h2 class="mb-2 text-sm font-semibold text-text">重练卷（保留最近 3 份）</h2>
      <div class="space-y-2">
        <div
          v-for="drill in drills"
          :key="drill.paperId"
          class="flex flex-wrap items-center justify-between gap-2 rounded-control bg-surface-muted px-3 py-2 text-sm"
        >
          <div class="min-w-0">
            <p class="truncate text-text">{{ drill.paper.title }}</p>
            <p class="text-xs text-muted">
              生成于 {{ formatMonthDay(drill.importedAt) }} ·
              <template v-if="drill.attemptCount > 0">
                考过 {{ drill.attemptCount }} 次 · 最近正确率 {{ drill.lastAccuracy ?? '—' }}%
              </template>
              <template v-else-if="drill.hasAttempt">有未完成作答</template>
              <template v-else>未作答</template>
            </p>
            <p v-if="drill.recentAttempts.length > 1" class="mt-1 text-xs text-muted">
              最近 {{ drill.recentAttempts.length }} 次：
              <span v-for="(attempt, index) in drill.recentAttempts" :key="attempt.id" class="mr-2 whitespace-nowrap">
                {{ formatMonthDay(attempt.submittedAt) }} {{ attempt.accuracy ?? '—' }}%
                <span v-if="index < drill.recentAttempts.length - 1">/</span>
              </span>
            </p>
          </div>
          <div class="flex shrink-0 items-center gap-2">
            <ElButton size="small" type="primary" plain @click="router.push(`/exam/run/${drill.paperId}`)">
              进入作答
            </ElButton>
            <ElButton size="small" link type="danger" @click="removeDrill(drill)">删除</ElButton>
          </div>
        </div>
      </div>
    </section>

    <p v-if="loading" class="text-sm text-muted">正在读取作答记录…</p>

    <ElEmpty v-else-if="wrongItems.length === 0" description="目前没有错题：要么还没交卷，要么最近一次都做对了" />

    <template v-else>
      <div class="flex flex-wrap gap-2">
        <ElTag v-for="group in moduleGroups" :key="group.module" size="small" type="info">
          {{ group.label }} {{ group.count }}
          <span class="ml-1 text-muted">
            {{ group.kinds.map((kind) => `${kind.label}${kind.count}`).join(' · ') }}
          </span>
        </ElTag>
      </div>

      <div v-if="kindAccuracy.length" class="rounded-card border border-border bg-surface p-4 shadow-card">
        <h2 class="text-sm font-semibold text-text">正确率低于 80% 的题型</h2>
        <ul class="mt-2 space-y-1 text-xs">
          <li v-for="row in kindAccuracy" :key="`${row.module}-${row.kind}`" class="flex items-center justify-between gap-2">
            <span class="text-text">{{ row.moduleLabel }} · {{ row.kindLabel }}</span>
            <span class="text-muted">{{ row.correct }}/{{ row.total }} · {{ row.accuracy }}%</span>
          </li>
        </ul>
      </div>

      <ul class="space-y-3">
        <li
          v-for="item in filtered"
          :key="`${item.attemptId}-${item.questionId}`"
          class="rounded-card border border-border bg-surface p-4 shadow-card"
        >
          <div class="flex flex-wrap items-center gap-2 text-xs text-muted">
            <ElTag size="small">{{ EXAM_MODULE_LABELS[item.module] }}</ElTag>
            <ElTag size="small" type="info">{{ EXAM_KIND_LABELS[item.kind] }}</ElTag>
            <span class="font-mono">Q{{ item.number }}</span>
            <span class="min-w-0 flex-1 truncate">{{ item.partTitle }} · {{ item.paperTitle }}</span>
            <span>{{ formatMonthDay(item.submittedAt) }}</span>
          </div>
          <p class="mt-2 text-sm leading-relaxed text-text">{{ item.prompt }}</p>
          <ul v-if="item.options?.length" class="mt-1 space-y-0.5 text-xs text-muted">
            <li v-for="option in item.options" :key="option">{{ option }}</li>
          </ul>
          <div class="mt-2 grid gap-1 text-xs sm:grid-cols-2">
            <p class="text-danger">
              你的答案：<span class="font-medium">{{ item.response || '（未作答）' }}</span>
            </p>
            <p class="text-success">
              参考答案：<span class="font-medium">{{ item.accepted.join(' / ') || '—' }}</span>
            </p>
          </div>
          <p v-if="item.explanation" class="mt-2 rounded-control bg-surface-muted px-3 py-2 text-xs leading-5 text-muted">
            {{ item.explanation }}
          </p>
          <div v-if="item.kind === 'fill-blank'" class="mt-2 flex flex-wrap items-center gap-2">
            <ElButton
              v-for="answer in item.accepted"
              :key="answer"
              size="small"
              text
              @click="addToNotebook(answer)"
            >
              + 生词本「{{ answer }}」
            </ElButton>
          </div>
        </li>
      </ul>

      <p v-if="filtered.length === 0" class="text-sm text-muted">当前筛选下没有错题。</p>
      <div v-if="hasMoreAttempts" class="text-center">
        <ElButton size="small" :loading="loadingMore" @click="loadMoreAttempts">加载更早的作答记录</ElButton>
      </div>
    </template>
  </div>
</template>
