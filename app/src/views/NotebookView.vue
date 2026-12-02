<script setup lang="ts">
/**
 * @description 生词本页（PRD 0.x P1 生词本）：手动添加（来源与上下文）、自动/手动关联词条、
 * 加入复习计划与删除。匹配规则：精确匹配词包 lemma+variants，不做词形还原（PRD 8.4）。
 */
import { onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import type { NotebookEntry, NotebookSource } from '@/models/learning'
import { getEntry, getPack } from '@/packs/environment-60'
import { notebookService } from '@/services/notebookService'
import { formatClock, formatMonthDay } from '@/utils/datetime'

const SOURCE_OPTIONS: Array<{ value: NotebookSource; label: string }> = [
  { value: 'manual', label: '手动添加' },
  { value: 'dictation', label: '听写错词' },
  { value: 'reading', label: '阅读错题' },
  { value: 'external', label: '外部导入' },
]
const SOURCE_LABELS: Record<NotebookSource, string> = {
  manual: '手动',
  dictation: '听写',
  reading: '阅读',
  external: '外部',
}

const pack = getPack()

const entries = ref<NotebookEntry[]>([])
const inPlan = ref(new Set<string>())
const addForm = ref({ originalText: '', context: '', source: 'manual' as NotebookSource })
const addError = ref('')
const addMessage = ref('')
const associateText = ref<Record<string, string>>({})
const associateError = ref<Record<string, string>>({})

onMounted(loadEntries)

async function loadEntries(): Promise<void> {
  entries.value = await notebookService.list()
  const planStates = await Promise.all(
    entries.value
      .filter((entry) => entry.entryId !== undefined)
      .map(async (entry) => [entry.entryId!, await notebookService.isInStudyPlan(entry.entryId!)] as const),
  )
  inPlan.value = new Set(planStates.filter(([, planned]) => planned).map(([entryId]) => entryId))
}

async function onAdd(event: Event): Promise<void> {
  const form = event.target as HTMLFormElement
  addError.value = ''
  addMessage.value = ''
  if (!addForm.value.originalText.trim()) {
    addError.value = '请输入要保存的词或短语'
    return
  }
  const before = entries.value.length
  await notebookService.add({
    originalText: addForm.value.originalText,
    context: addForm.value.context,
    source: addForm.value.source,
  })
  await loadEntries()
  addMessage.value = entries.value.length === before ? '该内容已在生词本中，未重复添加' : '已加入生词本'
  addForm.value.originalText = ''
  addForm.value.context = ''
  form.reset()
}

async function onAssociate(entry: NotebookEntry): Promise<void> {
  associateError.value = { ...associateError.value, [entry.id]: '' }
  const text = associateText.value[entry.id]?.trim() ?? ''
  if (!text) {
    associateError.value = { ...associateError.value, [entry.id]: '请输入要关联的词形' }
    return
  }
  const matched = await notebookService.associateByLemma(entry.id, text)
  if (!matched) {
    associateError.value = {
      ...associateError.value,
      [entry.id]: '未在词包中找到该词形（仅支持精确匹配，不做变形还原）',
    }
    return
  }
  associateText.value = { ...associateText.value, [entry.id]: '' }
  await loadEntries()
}

async function onUnassociate(entry: NotebookEntry): Promise<void> {
  await notebookService.unassociate(entry.id)
  await loadEntries()
}

async function onAddToPlan(entryId: string): Promise<void> {
  await notebookService.addToStudyPlan(entryId)
  const next = new Set(inPlan.value)
  next.add(entryId)
  inPlan.value = next
}

async function onRemove(entry: NotebookEntry): Promise<void> {
  const confirmed = window.confirm(`确定从生词本删除「${entry.originalText}」吗？`)
  if (!confirmed) return
  await notebookService.remove(entry.id)
  await loadEntries()
}

function displayTime(ts: number): string {
  return `${formatMonthDay(ts)} ${formatClock(ts)}`
}
</script>

<template>
  <div class="flex flex-col gap-6">
    <div class="flex items-center justify-between">
      <h1 class="text-xl font-bold">生词本</h1>
      <RouterLink to="/" class="text-sm text-muted underline-offset-4 hover:underline">返回首页</RouterLink>
    </div>

    <!-- 添加表单 -->
    <section class="rounded-2xl border border-border bg-surface p-5">
      <h2 class="mb-1 text-base font-semibold">添加词或短语</h2>
      <p class="mb-4 text-sm text-muted">与词包词形精确匹配时会自动关联；短语保留原文，可稍后手动关联。</p>
      <form class="space-y-3" @submit.prevent="onAdd">
        <label class="block">
          <span class="mb-1 block text-sm text-text">原文</span>
          <input
            v-model="addForm.originalText"
            type="text"
            class="w-full max-w-md rounded-lg border border-border bg-surface-muted px-3 py-2 text-text"
            placeholder="例如：ecosystem 或 carbon footprint"
          />
        </label>
        <label class="block">
          <span class="mb-1 block text-sm text-text">上下文（可选）</span>
          <input
            v-model="addForm.context"
            type="text"
            class="w-full max-w-md rounded-lg border border-border bg-surface-muted px-3 py-2 text-text"
            placeholder="遇到这个词的句子或出处"
          />
        </label>
        <label class="flex items-center gap-2 text-sm text-text">
          来源
          <select
            v-model="addForm.source"
            class="rounded-lg border border-border bg-surface-muted px-2 py-1.5 text-text"
          >
            <option v-for="option in SOURCE_OPTIONS" :key="option.value" :value="option.value">
              {{ option.label }}
            </option>
          </select>
        </label>
        <p v-if="addError" class="text-sm text-danger">{{ addError }}</p>
        <div class="flex items-center gap-3">
          <button
            type="submit"
            class="rounded-lg bg-primary px-5 py-2 text-sm font-semibold text-white transition-colors duration-200 hover:bg-primary-hover"
          >
            添加
          </button>
          <span v-if="addMessage" class="text-sm text-success">{{ addMessage }}</span>
        </div>
      </form>
    </section>

    <!-- 列表 -->
    <section v-if="entries.length" class="space-y-3">
      <h2 class="text-base font-semibold">已保存（{{ entries.length }}）</h2>
      <article
        v-for="entry in entries"
        :key="entry.id"
        class="rounded-2xl border border-border bg-surface p-4 text-sm"
      >
        <div class="mb-1 flex flex-wrap items-baseline gap-2">
          <strong class="text-base text-text">{{ entry.originalText }}</strong>
          <span class="rounded-full bg-surface-muted px-2 py-0.5 text-xs text-muted">
            {{ SOURCE_LABELS[entry.source] }}
          </span>
          <span class="text-xs text-muted">{{ displayTime(entry.createdAt) }}</span>
        </div>

        <p v-if="entry.context" class="mb-2 text-muted">{{ entry.context }}</p>

        <!-- 已关联词条 -->
        <div v-if="entry.entryId && getEntry(entry.entryId)" class="mb-2 flex flex-wrap items-center gap-2">
          <span class="text-text">
            已关联：<strong>{{ getEntry(entry.entryId)?.lemma }}</strong>
            <span class="text-muted">（{{ getEntry(entry.entryId)?.meaningZh }}）</span>
          </span>
          <button
            v-if="inPlan.has(entry.entryId)"
            type="button"
            class="rounded-lg border border-border bg-surface-muted px-3 py-1 text-xs text-muted"
            disabled
          >
            已在复习计划中
          </button>
          <button
            v-else
            type="button"
            class="rounded-lg border border-primary bg-primary-soft px-3 py-1 text-xs text-primary transition-colors duration-200 hover:bg-primary/20"
            @click="onAddToPlan(entry.entryId)"
          >
            加入复习计划
          </button>
          <button
            type="button"
            class="rounded-lg border border-border bg-surface-muted px-3 py-1 text-xs text-muted transition-colors duration-200 hover:border-primary"
            @click="onUnassociate(entry)"
          >
            解除关联
          </button>
        </div>

        <!-- 未关联：手动关联 -->
        <form
          v-else
          class="mb-2 flex flex-wrap items-center gap-2"
          @submit.prevent="onAssociate(entry)"
        >
          <label class="text-muted">关联词包词条</label>
          <input
            v-model="associateText[entry.id]"
            type="text"
            list="pack-lemmas"
            class="w-48 rounded-lg border border-border bg-surface-muted px-2 py-1 text-text"
            placeholder="输入词形"
          />
          <datalist id="pack-lemmas">
            <option v-for="packEntry in pack.entries" :key="packEntry.id" :value="packEntry.lemma" />
          </datalist>
          <button
            type="submit"
            class="rounded-lg border border-border bg-surface-muted px-3 py-1 text-xs text-text transition-colors duration-200 hover:border-primary"
          >
            确认关联
          </button>
          <p v-if="associateError[entry.id]" class="w-full text-xs text-danger">
            {{ associateError[entry.id] }}
          </p>
        </form>

        <button
          type="button"
          class="rounded-lg border border-danger bg-surface-muted px-3 py-1 text-xs text-danger transition-colors duration-200 hover:border-danger"
          @click="onRemove(entry)"
        >
          删除
        </button>
      </article>
    </section>

    <section v-else class="rounded-2xl border border-border bg-surface p-5 text-sm text-muted">
      生词本还是空的。学习中遇到难记的词，可以在卡片背面或听写结果里加入生词本。
    </section>
  </div>
</template>
