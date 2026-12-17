<script setup lang="ts">
/**
 * @description 词书中心：内置「雅思词汇真经」与用户导入词书的切换浏览与搜索。
 * 浏览列表为虚拟滚动（D44）：内置书按 22 章、导入书按首字母分组，整本书只渲染可视区域内的行
 * （3,592 词的 DOM 由约 4 万节点降到 1,000 以内），学习状态按可视区间批量读取。
 * 顶部搜索覆盖当前词书全部词条，命中平铺按相关度排序。导入入口支持 .xls/.xlsx/.pdf，
 * 解析结果先预览确认再入库（vocabImportService）。
 */
import { Search, Upload } from '@element-plus/icons-vue'
import {
  ElButton,
  ElDialog,
  ElEmpty,
  ElIcon,
  ElInput,
  ElMessage,
  ElMessageBox,
  ElOption,
  ElProgress,
  ElRadioGroup,
  ElRadioButton,
  ElSelect,
  ElSkeleton,
  ElTag,
} from 'element-plus'
import { computed, onMounted, ref, shallowRef, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { useVirtualList } from '@/composables/useVirtualList'
import { topicIdOfGroup, topicOfEntry, VOCAB_TOPICS } from '@/core/topics'
import { highlightSegments, searchEntries, type SearchableEntry } from '@/core/wordSearch'
import type { Card, CardState } from '@/models/learning'
import type { VocabBook } from '@/models/vocab-book'
import { allEntries, ensureEntryCatalog } from '@/services/entryCatalog'
import { studyPlanService } from '@/services/studyPlanService'
import { studyService } from '@/services/studyService'
import { parseAndValidateVocabFile, type VocabFileParseOutcome } from '@/services/vocabImportService'
import { vocabService } from '@/services/vocabService'
import { getPack } from '@/packs/environment-60'

const STATE_LABELS: Record<CardState, string> = {
  new: '新词',
  learning: '学习中',
  review: '复习中',
  suspended: '已挂起',
}

/** 虚拟列表的固定行高（px）：与模板中行的 :style 绑定，保证定位计算与实际渲染一致。 */
const HEADER_ROW_HEIGHT = 44
const WORD_ROW_HEIGHT = 40

/** 搜索结果最多平铺展示的条数。 */
const SEARCH_LIMIT = 60

/** 浏览列表的一行：分组表头（章节或首字母）或词条。 */
interface HeaderRow {
  kind: 'header'
  key: string
  height: number
  title: string
  note: string
}
interface WordRow {
  kind: 'word'
  key: string
  height: number
  item: SearchableEntry
}
type BrowseRow = HeaderRow | WordRow

const pack = getPack()
const groupTitleById = new Map<string, string>(pack.groups.map((group) => [group.id, group.title]))

const books = ref<VocabBook[]>([])
const loading = ref(true)
const loadError = ref('')
const activeBookId = ref<string>('')
/** 学习计划当前绑定的词书；浏览别的书不等于切换学习计划。 */
const activeStudyBookId = ref<string>('')
const query = ref('')
const cardsByEntry = shallowRef(new Map<string, Card>())
/** 已查询过学习状态的词条（含「无卡片」）：滚动回来时不重复查库。 */
const stateChecked = new Set<string>()
const statePending = new Set<string>()
let stateErrorShown = false
const groupAdding = ref(false)

// 导入对话框状态
const importVisible = ref(false)
const importing = ref(false)
const importProgress = ref(0)
const importFile = ref<File | null>(null)
const importOutcome = ref<VocabFileParseOutcome | null>(null)
const importTitle = ref('')

const activeBook = computed(() => books.value.find((book) => book.bookId === activeBookId.value))
const isBuiltin = computed(() => activeBook.value?.bookId === 'ielts-zhenjing')
const isActiveStudyBook = computed(() => activeBook.value?.bookId === activeStudyBookId.value)

/** 当前词书的搜索池（真经 = 内存词包；导入书 = 目录缓存中该书词条）。 */
const searchPool = computed<SearchableEntry[]>(() => {
  if (isBuiltin.value) {
    return pack.entries.map((entry) => ({ entry, groupTitle: groupTitleById.get(entry.groupId) ?? '' }))
  }
  const bookId = activeBookId.value
  return allEntries()
    .filter((entry) => entry.packId === bookId)
    .map((entry) => ({ entry, groupTitle: '' }))
})

const searching = computed(() => query.value.trim() !== '')

/** 搜索只算一次（D44）：命中列表与命中总数共用同一次搜索结果。 */
const searchResult = computed(() => (searching.value ? searchEntries(searchPool.value, query.value) : []))
const hits = computed(() => searchResult.value.slice(0, SEARCH_LIMIT))
const hitsTotal = computed(() => searchResult.value.length)

// 话题筛选（P1）：内置书按「章节 → 六大雅思话题」静态归纳过滤；'' = 全部。
// 词条级 topic 字段若被数据管线精标，话题归属优先取词条字段（topicOfEntry）。
const topicFilter = ref('')
const topicOptions = VOCAB_TOPICS.map((topic) => ({ value: topic.id, label: topic.label }))

function matchesTopic(entry: SearchableEntry['entry']): boolean {
  if (topicFilter.value === '') return true
  return topicOfEntry(entry) === topicFilter.value
}

/** 浏览行：分组表头 + 词条，保持词书自身顺序；只在切换词书/话题时重建，滚动不重建。 */
const browseRows = computed<BrowseRow[]>(() => {
  const sections: Array<{ key: string; title: string; note: string; items: SearchableEntry[] }> = []
  if (isBuiltin.value) {
    const byGroup = new Map<string, SearchableEntry[]>()
    for (const item of searchPool.value) {
      if (!matchesTopic(item.entry)) continue
      const bucket = byGroup.get(item.entry.groupId) ?? []
      bucket.push(item)
      byGroup.set(item.entry.groupId, bucket)
    }
    for (const group of pack.groups) {
      if (topicFilter.value !== '' && topicIdOfGroup(group.id) !== topicFilter.value) continue
      const items = byGroup.get(group.id) ?? []
      if (items.length === 0) continue
      sections.push({
        key: group.id,
        title: group.title,
        note: group.description ?? '',
        items,
      })
    }
  } else {
    const byLetter = new Map<string, SearchableEntry[]>()
    for (const item of searchPool.value) {
      const letter = (item.entry.lemma[0] ?? '#').toUpperCase()
      const bucket = byLetter.get(letter) ?? []
      bucket.push(item)
      byLetter.set(letter, bucket)
    }
    for (const [letter, items] of [...byLetter.entries()].sort(([a], [b]) => a.localeCompare(b))) {
      sections.push({ key: letter, title: letter, note: `${items.length} 词`, items })
    }
  }
  const rows: BrowseRow[] = []
  for (const section of sections) {
    rows.push({
      kind: 'header',
      key: `header:${section.key}`,
      height: HEADER_ROW_HEIGHT,
      title: section.title,
      note: section.note,
    })
    for (const item of section.items) {
      rows.push({ kind: 'word', key: `word:${item.entry.id}`, height: WORD_ROW_HEIGHT, item })
    }
  }
  return rows
})

const {
  containerRef: listEl,
  firstVisibleIndex,
  visibleRows,
  totalHeight,
  topPadding,
  onScroll: onListScroll,
  scrollToKey,
  scrollToTop,
} = useVirtualList(browseRows)

// 切换词书后回到顶部，避免停在新词书的中段；换书时清空话题筛选（导入书无章节归纳）。
watch(activeBookId, () => {
  topicFilter.value = ''
  scrollToTop()
})
watch(topicFilter, () => {
  scrollToTop()
})

/** 分组快速跳转选项（章节或首字母）。 */
const jumpOptions = computed(() =>
  browseRows.value.flatMap((row) =>
    row.kind === 'header' ? [{ value: row.key, label: `${row.title} · ${row.note}` }] : [],
  ),
)

/** 视口顶部所在的分组：随滚动变化，作为跳转框的当前值显示。 */
const activeHeaderKey = computed(() => {
  for (let index = Math.min(firstVisibleIndex.value, browseRows.value.length - 1); index >= 0; index -= 1) {
    const row = browseRows.value[index]
    if (row?.kind === 'header') return row.key
  }
  return ''
})

function onJump(key: string): void {
  if (key) scrollToKey(key)
}

const bookSummary = computed(() => {
  if (isBuiltin.value) return pack.description
  const book = activeBook.value
  if (!book) return ''
  const source = book.source === 'excel' ? 'Excel 导入' : book.source === 'pdf' ? 'PDF 导入' : '内置'
  const date = book.importedAt ? new Date(book.importedAt).toLocaleDateString() : '—'
  return `来源：${source} · 导入于 ${date} · 共 ${book.wordCount} 词，点词进详情`
})

/** 可视区域内词条的学习状态：只查尚未查询过的词条，按批读取。 */
const visibleEntryIds = computed(() => {
  const ids: string[] = []
  for (const row of visibleRows.value) {
    if (row.kind === 'word') ids.push(row.item.entry.id)
  }
  return ids
})

watch(
  visibleEntryIds,
  (ids) => {
    void loadCardStates(ids)
  },
  { immediate: true },
)

async function loadCardStates(entryIds: readonly string[]): Promise<void> {
  const missing = entryIds.filter((id) => !stateChecked.has(id) && !statePending.has(id))
  if (missing.length === 0) return
  for (const id of missing) statePending.add(id)
  try {
    const cards = await studyService.getCardsByEntryIds(missing)
    cardsByEntry.value = new Map([...cardsByEntry.value, ...cards])
    for (const id of missing) stateChecked.add(id)
  } catch (error) {
    // 查询失败时不记为「已查询」，滚回该区域会重试；错误提示每次进入页面只出现一次。
    if (!stateErrorShown) {
      stateErrorShown = true
      ElMessage.error(`学习状态加载失败：${error instanceof Error ? error.message : '请重试'}`)
    }
  } finally {
    for (const id of missing) statePending.delete(id)
  }
}

function stateLabel(entryId: string): string {
  const card = cardsByEntry.value.get(entryId)
  return card ? STATE_LABELS[card.state] : '未学习'
}

/** 状态已查询且没有卡片时才显示「+ 计划」，避免已在计划中的词短暂出现可加按钮。 */
function canAddToPlan(entryId: string): boolean {
  return stateChecked.has(entryId) && !cardsByEntry.value.has(entryId)
}

function highlight(text: string, keyword: string) {
  return highlightSegments(text, keyword)
}

async function loadBooks(): Promise<void> {
  loading.value = true
  loadError.value = ''
  try {
    await ensureEntryCatalog()
    books.value = await vocabService.listBooks()
    activeStudyBookId.value = await studyPlanService.getActiveBookId()
    // 默认浏览当前学习词书；用户切到别的书只是浏览，不会改学习计划。
    const preferred = books.value.find((book) => book.bookId === activeStudyBookId.value)
    if (preferred) activeBookId.value = preferred.bookId
    else if (books.value.length > 0) activeBookId.value = books.value[0]!.bookId
  } catch (error) {
    loadError.value = error instanceof Error ? error.message : '请重试'
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  void loadBooks()
})

/** 浏览中的词书设为当前学习计划；另一本文的卡片与进度不删除、不重置。 */
async function activateCurrentBook(): Promise<void> {
  const book = activeBook.value
  if (!book || isActiveStudyBook.value) return
  try {
    await studyPlanService.setActiveBook(book.bookId)
    activeStudyBookId.value = book.bookId
    ElMessage.success(`已切换到《${book.title}》；另一本文的学习进度已保留`)
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '切换失败，请重试')
  }
}

/** 从非当前词书加入计划前先确认切换，避免“加了一个词却不知道计划换书了”。 */
async function confirmSwitchForPlan(book: VocabBook): Promise<boolean> {
  if (book.bookId === activeStudyBookId.value) return true
  try {
    await ElMessageBox.confirm(
      `当前学习计划属于另一本词书。加入《${book.title}》会把当前学习词书切换为它；原来那本文的卡片和进度都会保留，切回去可继续。`,
      '切换当前学习词书',
      { confirmButtonText: '切换并继续', cancelButtonText: '取消', type: 'info' },
    )
    return true
  } catch {
    return false
  }
}

async function addToPlan(entryId: string): Promise<void> {
  const book = activeBook.value
  if (!book || !(await confirmSwitchForPlan(book))) return
  try {
    await studyPlanService.setActiveBook(book.bookId)
    activeStudyBookId.value = book.bookId
    await vocabService.addEntriesToStudyPlan(book.bookId, [entryId])
    cardsByEntry.value = new Map([...cardsByEntry.value, ...(await studyService.getCardsByEntryIds([entryId]))])
    ElMessage.success('已加入当前学习计划，将从「开始今日学习」的新词进入')
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '加入学习计划失败，请重试')
  }
}

async function addWholeBook(): Promise<void> {
  const book = activeBook.value
  if (!book) return
  const count = isBuiltin.value ? pack.entries.length : book.wordCount
  const switching = book.bookId !== activeStudyBookId.value
  try {
    await ElMessageBox.confirm(
      `将把《${book.title}》的 ${count} 个词条全部加入学习计划（已有卡片的自动跳过）。新词会按「每日新词目标」分批进入学习队列，不会一次全部出现。${
        switching
          ? ' 加入后会把当前学习词书切换为这本；原来那本文的卡片和进度都会保留，切回去可继续。'
          : ''
      }`,
      switching ? '切换并加入学习计划' : '整本加入学习计划',
      { confirmButtonText: switching ? '切换并加入' : '加入', cancelButtonText: '取消', type: 'info' },
    )
  } catch {
    return
  }
  groupAdding.value = true
  try {
    await studyPlanService.setActiveBook(book.bookId)
    activeStudyBookId.value = book.bookId
    const ids = searchPool.value.map((item) => item.entry.id)
    const { added } = await vocabService.addEntriesToStudyPlan(book.bookId, ids)
    ElMessage.success(`已加入 ${added} 个新词，其余已在计划中`)
    // 学习状态已整体变化：清空缓存，按当前可视区间重新读取。
    stateChecked.clear()
    cardsByEntry.value = new Map()
    await loadCardStates(visibleEntryIds.value)
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '整本加入失败，请重试')
  } finally {
    groupAdding.value = false
  }
}

// ---------- 导入流程 ----------

function openImport(): void {
  importFile.value = null
  importOutcome.value = null
  importTitle.value = ''
  importProgress.value = 0
  importVisible.value = true
}

function onPickFile(event: Event): void {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0] ?? null
  input.value = ''
  if (!file) return
  void handleFile(file)
}

async function handleFile(file: File): Promise<void> {
  importFile.value = file
  importOutcome.value = null
  importTitle.value = file.name.replace(/\.[^.]+$/, '')
  try {
    importOutcome.value = await parseAndValidateVocabFile(file)
  } catch (error) {
    importFile.value = null
    ElMessage.error(error instanceof Error ? error.message : '解析失败')
  }
}

/** bookId 约定：书名含 8000/9400 时映射到固定书号，其余按时间戳生成。 */
function bookIdOf(title: string): string {
  if (/8000/.test(title)) return 'ielts-8000'
  if (/9400/.test(title)) return 'ielts-9400'
  return `user-${Date.now().toString(36)}`
}

async function confirmImport(): Promise<void> {
  if (!importFile.value || !importOutcome.value) return
  const title = importTitle.value.trim()
  if (!title) {
    ElMessage.warning('请填写书名')
    return
  }
  importing.value = true
  importProgress.value = 0
  try {
    const book = await vocabService.importBook(
      bookIdOf(title),
      title,
      importOutcome.value.result.entries,
      importOutcome.value.kind === 'excel' ? 'excel' : 'pdf',
      (imported, total) => {
        importProgress.value = total > 0 ? Math.round((imported / total) * 100) : 100
      },
    )
    books.value = await vocabService.listBooks()
    activeBookId.value = book.bookId
    importVisible.value = false
    ElMessage.success(`《${book.title}》导入完成，共 ${book.wordCount} 词`)
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '导入失败')
  } finally {
    importing.value = false
  }
}

async function removeBook(book: VocabBook): Promise<void> {
  if (vocabService.isBuiltinBook(book.bookId)) return
  try {
    await ElMessageBox.confirm(
      `删除《${book.title}》将移除全部 ${book.wordCount} 条词条；已加入学习计划的卡片与复习历史保留，可在设置页处理。`,
      '删除词书',
      { confirmButtonText: '删除', cancelButtonText: '取消', type: 'warning' },
    )
  } catch {
    return
  }
  await vocabService.removeBook(book.bookId)
  books.value = await vocabService.listBooks()
  if (activeBookId.value === book.bookId && books.value.length > 0) {
    activeBookId.value = books.value[0]!.bookId
  }
  activeStudyBookId.value = await studyPlanService.getActiveBookId()
  ElMessage.success('词书已删除')
}
</script>

<template>
  <div class="flex flex-col gap-6">
    <div class="flex items-center justify-between">
      <div>
        <p class="type-eyebrow mb-1">词书中心</p>
        <h1 class="type-h1">词书</h1>
      </div>
      <div class="flex items-center gap-2">
        <el-button :icon="Upload" type="primary" plain @click="openImport">导入 Excel / PDF</el-button>
        <RouterLink to="/" class="no-underline">
          <el-button link type="primary">返回首页</el-button>
        </RouterLink>
      </div>
    </div>

    <!-- 词书切换 -->
    <div class="flex flex-wrap items-center gap-3">
      <el-radio-group v-model="activeBookId">
        <el-radio-button v-for="book in books" :key="book.bookId" :value="book.bookId">
          {{ book.title }}
        </el-radio-button>
      </el-radio-group>
      <el-tag v-if="activeBook" effect="plain" size="large">
        {{ isBuiltin ? pack.entries.length : activeBook.wordCount }} 词
      </el-tag>
      <el-tag v-if="isActiveStudyBook" type="success" effect="light" size="large">当前学习</el-tag>
      <el-button v-else-if="activeBook" size="small" type="primary" plain @click="activateCurrentBook">
        设为当前学习
      </el-button>
      <!-- 话题筛选（内置书专属）：按六大雅思话题归纳章节，贴近写作/口语取词场景 -->
      <el-select
        v-if="isBuiltin"
        v-model="topicFilter"
        class="w-44"
        size="small"
        placeholder="全部话题"
        clearable
      >
        <el-option v-for="option in topicOptions" :key="option.value" :label="option.label" :value="option.value" />
      </el-select>
      <div class="ml-auto flex items-center gap-2">
        <el-button size="small" :loading="groupAdding" @click="addWholeBook">整本加入学习计划</el-button>
        <el-button
          v-if="activeBook && !isBuiltin"
          size="small"
          type="danger"
          plain
          @click="removeBook(activeBook)"
        >
          删除词书
        </el-button>
      </div>
    </div>

    <el-input
      v-model="query"
      size="large"
      clearable
      :prefix-icon="Search"
      placeholder="搜索单词或释义，如 drought / 干旱（仅搜索当前词书）"
      aria-label="搜索词条"
      @keydown.esc="query = ''"
    />

    <!-- 搜索结果模式 -->
    <template v-if="searching">
      <p class="text-sm text-muted">
        <template v-if="hitsTotal > 0">
          找到 {{ hitsTotal }} 个匹配，显示前 {{ Math.min(hits.length, hitsTotal) }} 个（按相关度排序）
        </template>
        <template v-else>没有匹配的词条</template>
      </p>

      <ul
        v-if="hits.length > 0"
        class="divide-y divide-divider overflow-hidden rounded-card border border-border bg-surface anim-fade-up"
      >
        <li v-for="hit in hits" :key="hit.entry.id">
          <RouterLink
            :to="`/word/${hit.entry.id}`"
            class="flex items-center justify-between gap-3 px-4 py-2.5 text-sm no-underline transition-colors duration-200 hover:bg-surface-muted"
          >
            <span class="flex min-w-0 flex-col gap-0.5">
              <span class="flex items-baseline gap-2">
                <strong class="type-word text-base text-text">
                  <template v-for="(segment, index) in highlight(hit.entry.lemma, query)" :key="`lemma-${index}`">
                    <span v-if="segment.hit" class="rounded-xs bg-primary-soft px-0.5 text-primary">{{ segment.text }}</span>
                    <template v-else>{{ segment.text }}</template>
                  </template>
                </strong>
                <span class="text-xs text-muted">{{ hit.entry.pos }}</span>
              </span>
              <span class="truncate text-xs text-muted">
                <template v-for="(segment, index) in highlight(hit.entry.meaningZh, query)" :key="`meaning-${index}`">
                  <span v-if="segment.hit" class="rounded-xs bg-primary-soft px-0.5 text-primary">{{ segment.text }}</span>
                  <template v-else>{{ segment.text }}</template>
                </template>
              </span>
            </span>
            <span class="flex shrink-0 items-center gap-2">
              <span v-if="hit.groupTitle" class="text-xs text-muted">{{ hit.groupTitle }}</span>
              <el-tag size="small" effect="plain">{{ stateLabel(hit.entry.id) }}</el-tag>
            </span>
          </RouterLink>
        </li>
      </ul>

      <el-empty v-else description="换个关键词试试：支持中文释义，如「干旱」" />
    </template>

    <!-- 浏览模式 -->
    <template v-else>
      <el-skeleton v-if="loading" :rows="10" animated class="rounded-card border border-border bg-surface p-4" />

      <div v-else-if="loadError" class="py-8">
        <el-empty :description="`词书列表加载失败：${loadError}`">
          <el-button type="primary" @click="loadBooks">重试</el-button>
        </el-empty>
      </div>

      <el-empty v-else-if="!activeBook" description="还没有词书，点右上角「导入 Excel / PDF」创建" />

      <template v-else>
        <div class="flex flex-wrap items-center gap-3">
          <p class="min-w-0 flex-1 text-sm text-muted">{{ bookSummary }}</p>
          <el-select
            class="w-56"
            :model-value="activeHeaderKey"
            placeholder="跳转到章节"
            aria-label="跳转到章节"
            @update:model-value="onJump"
          >
            <el-option
              v-for="option in jumpOptions"
              :key="option.value"
              :label="option.label"
              :value="option.value"
            />
          </el-select>
        </div>

        <div v-if="browseRows.length === 0" class="py-8">
          <el-empty description="这本词书还没有词条，请先导入">
            <el-button type="primary" :icon="Upload" @click="openImport">导入 Excel / PDF</el-button>
          </el-empty>
        </div>

        <!-- 虚拟列表：固定高度的滚动容器 + 总高度占位 + 位移补齐，只渲染可视区域内的行 -->
        <div
          v-else
          ref="listEl"
          class="h-[calc(100vh-22rem)] min-h-80 overflow-y-auto overscroll-contain rounded-card border border-border bg-surface"
          tabindex="0"
          aria-label="词条列表，可上下滚动浏览"
          @scroll="onListScroll"
        >
          <div class="relative" :style="{ height: `${totalHeight}px` }">
            <div :style="{ transform: `translateY(${topPadding}px)` }">
              <template v-for="row in visibleRows" :key="row.key">
                <div
                  v-if="row.kind === 'header'"
                  class="flex items-center gap-2 border-b border-divider bg-surface-muted px-4"
                  :style="{ height: `${row.height}px` }"
                >
                  <h2 class="text-sm font-semibold text-text">{{ row.title }}</h2>
                  <span class="truncate text-xs text-muted">{{ row.note }}</span>
                </div>
                <div
                  v-else
                  class="flex items-center justify-between gap-3 border-b border-divider px-4 text-sm transition-colors duration-200 hover:bg-surface-muted"
                  :style="{ height: `${row.height}px` }"
                >
                  <RouterLink :to="`/word/${row.item.entry.id}`" class="min-w-0 flex-1 no-underline">
                    <span class="flex items-baseline gap-2">
                      <strong class="type-word shrink-0 text-base text-text">{{ row.item.entry.lemma }}</strong>
                      <span class="shrink-0 text-xs text-muted">{{ row.item.entry.pos }}</span>
                      <span class="truncate text-muted">{{ row.item.entry.meaningZh }}</span>
                    </span>
                  </RouterLink>
                  <span class="flex shrink-0 items-center gap-2">
                    <el-tag size="small" effect="plain">{{ stateLabel(row.item.entry.id) }}</el-tag>
                    <el-button
                      v-if="canAddToPlan(row.item.entry.id)"
                      size="small"
                      link
                      type="primary"
                      @click="addToPlan(row.item.entry.id)"
                    >
                      + 计划
                    </el-button>
                  </span>
                </div>
              </template>
            </div>
          </div>
        </div>
      </template>
    </template>

    <!-- 导入对话框 -->
    <el-dialog v-model="importVisible" title="导入词书（Excel / PDF）" width="560px">
      <div class="flex flex-col gap-4 text-sm">
        <p class="text-muted">
          支持「序号 / 词条 / 词性释义」格式的 .xls / .xlsx 词汇表与含文本层的 PDF；
          扫描版 PDF 无文本层无法解析，请优先用 Excel 版。
        </p>

        <label class="inline-flex cursor-pointer items-center gap-2 rounded-control border border-dashed border-border px-4 py-3 transition-colors hover:border-primary">
          <input
            type="file"
            accept=".xls,.xlsx,.pdf"
            class="hidden"
            aria-label="选择词汇文件"
            @change="onPickFile"
          />
          <el-icon><Upload /></el-icon>
          <span>选择文件（.xls / .xlsx / .pdf）</span>
        </label>

        <p v-if="importFile" class="text-text">已选择：{{ importFile.name }}</p>

        <template v-if="importOutcome">
          <div class="rounded-card bg-surface-muted p-3">
            <p class="font-semibold text-text">
              解析出 {{ importOutcome.result.entries.length }} 个词条
              <span v-if="importOutcome.sheetNames">（工作表：{{ importOutcome.sheetNames.join('、') }}）</span>
            </p>
            <p v-if="importOutcome.result.skipped.length > 0" class="mt-1 text-xs text-warn">
              有 {{ importOutcome.result.skipped.length }} 行未能解析（{{ importOutcome.result.skipped[0]?.reason }}等），将被忽略
            </p>
            <ul class="mt-2 max-h-48 divide-y divide-divider overflow-y-auto rounded-control border border-border bg-surface">
              <li v-for="entry in importOutcome.result.entries.slice(0, 10)" :key="`${entry.line}-${entry.lemma}`" class="px-3 py-1.5 text-xs">
                <strong class="type-word text-sm">{{ entry.lemma }}</strong>
                <span class="ml-1 text-muted">{{ entry.pos }} {{ entry.meaningZh }}</span>
              </li>
            </ul>
            <p class="mt-1 text-xs text-muted">仅预览前 10 条，全部词条以解析结果为准</p>
          </div>

          <el-input v-model="importTitle" placeholder="书名（将显示在词书切换栏）" aria-label="书名" />

          <el-progress v-if="importing" :percentage="importProgress" :stroke-width="10" />
        </template>
      </div>

      <template #footer>
        <el-button @click="importVisible = false">取消</el-button>
        <el-button
          type="primary"
          :disabled="!importOutcome"
          :loading="importing"
          @click="confirmImport"
        >
          确认导入
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>
