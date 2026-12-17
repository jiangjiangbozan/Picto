<script setup lang="ts">
// 答题卡导航：按 Part 分组展示题号，区分已答 / 未答 / 当前 / 标记，支持折叠、标记模式与当前题自动定位。
// 只做展示与交互事件，不参与判分，也不直接读写 attempt（标记为页面内 UI 状态）。
import { computed, nextTick, ref, watch } from 'vue'

type SheetQuestion = { id: string; number: number }
type SheetGroup = { id: string; label: string; questions: SheetQuestion[] }

const props = withDefaults(
  defineProps<{
    groups: SheetGroup[]
    answers: Record<string, string>
    currentId?: string
    flagged?: string[]
    variant?: 'inline' | 'drawer'
  }>(),
  { currentId: '', flagged: () => [], variant: 'drawer' },
)

const emit = defineEmits<{ select: [id: string]; toggleFlag: [id: string] }>()

const flagMode = ref(false)
const openGroups = ref<string[]>([])
const root = ref<HTMLElement | null>(null)

const answeredTotal = computed(
  () =>
    props.groups.reduce(
      (sum, group) => sum + group.questions.filter((question) => isAnswered(question.id)).length,
      0,
    ),
)
const questionTotal = computed(() =>
  props.groups.reduce((sum, group) => sum + group.questions.length, 0),
)
const answeredPercent = computed(() =>
  questionTotal.value === 0 ? 0 : Math.round((answeredTotal.value / questionTotal.value) * 100),
)

function isAnswered(id: string): boolean {
  return (props.answers[id] ?? '').trim().length > 0
}

function isFlagged(id: string): boolean {
  return props.flagged.includes(id)
}

function shortLabel(index: number): string {
  return `P${index + 1}`
}

function groupAnswered(group: SheetGroup): number {
  return group.questions.filter((question) => isAnswered(question.id)).length
}

function isOpen(groupId: string): boolean {
  return openGroups.value.includes(groupId)
}

function toggleGroup(groupId: string): void {
  openGroups.value = isOpen(groupId)
    ? openGroups.value.filter((id) => id !== groupId)
    : [...openGroups.value, groupId]
}

function cellClass(id: string): string[] {
  const answered = isAnswered(id)
  return [
    'relative flex items-center justify-center rounded-md border font-medium tabular-nums transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
    props.variant === 'inline' ? 'h-7 w-7 text-[11px]' : 'h-9 w-full text-xs',
    answered
      ? 'border-primary-fill bg-primary-fill text-on-primary hover:bg-primary-fill-hover'
      : 'border-border bg-surface-muted text-muted hover:-translate-y-0.5 hover:border-primary hover:text-primary',
    isFlagged(id) && !answered ? 'border-warn' : '',
    props.currentId === id ? 'ring-2 ring-primary ring-offset-1 ring-offset-surface' : '',
  ]
}

function onCell(id: string): void {
  if (flagMode.value) {
    emit('toggleFlag', id)
    return
  }
  emit('select', id)
}

async function scrollToCurrent(): Promise<void> {
  if (!props.currentId) return
  await nextTick()
  const target = root.value?.querySelector<HTMLElement>(`[data-qid="${props.currentId}"]`)
  target?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' })
}

function groupOfCurrent(): SheetGroup | undefined {
  return props.groups.find((group) =>
    group.questions.some((question) => question.id === props.currentId),
  )
}

watch(
  () => props.currentId,
  () => {
    const group = groupOfCurrent()
    if (props.variant === 'drawer' && group && !isOpen(group.id)) {
      openGroups.value = [...openGroups.value, group.id]
    }
    void scrollToCurrent()
  },
)

watch(
  () => props.groups,
  (groups) => {
    const current = groupOfCurrent()
    const first = groups[0]
    openGroups.value = current ? [current.id] : first ? [first.id] : []
    void scrollToCurrent()
  },
  { immediate: true },
)
</script>

<template>
  <div v-if="variant === 'inline'" class="flex min-w-0 flex-1 items-center gap-1">
    <div ref="root" class="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto py-0.5">
      <template v-for="(group, groupIndex) in groups" :key="group.id">
        <span v-if="groupIndex > 0" class="h-4 w-px shrink-0 bg-border" aria-hidden="true" />
        <span class="shrink-0 pr-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted">
          {{ shortLabel(groupIndex) }}
        </span>
        <button
          v-for="question in group.questions"
          :key="question.id"
          type="button"
          :data-qid="question.id"
          :title="`第 ${question.number} 题`"
          :aria-current="currentId === question.id ? 'true' : undefined"
          :class="cellClass(question.id)"
          @click="onCell(question.id)"
        >
          {{ question.number }}
          <span
            v-if="isFlagged(question.id)"
            class="absolute right-0.5 top-0.5 h-1.5 w-1.5 rounded-full bg-warn"
            aria-hidden="true"
          />
        </button>
      </template>
    </div>
    <span class="shrink-0 text-[11px] tabular-nums text-muted">
      {{ answeredTotal }} / {{ questionTotal }}
    </span>
  </div>

  <div v-else ref="root" class="flex flex-col gap-3">
    <div class="rounded-control border border-border bg-surface-muted px-3 py-2.5">
      <div class="flex items-baseline justify-between">
        <span class="text-xs text-muted">已作答</span>
        <span class="text-sm font-semibold tabular-nums text-text">
          {{ answeredTotal }} / {{ questionTotal }}
        </span>
      </div>
      <div class="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-border">
        <div
          class="h-full rounded-full bg-primary transition-all duration-300"
          :style="{ width: `${answeredPercent}%` }"
        />
      </div>
      <button
        type="button"
        class="mt-2.5 flex w-full items-center justify-between rounded-md border px-2.5 py-1.5 text-xs transition-colors"
        :class="
          flagMode
            ? 'border-warn bg-surface text-warn'
            : 'border-border bg-surface text-muted hover:border-primary hover:text-primary'
        "
        @click="flagMode = !flagMode"
      >
        <span>{{ flagMode ? '标记模式已开启' : '标记模式' }}</span>
        <span class="text-[11px]">{{ flagMode ? '点击题号打标' : '点击题号跳转' }}</span>
      </button>
    </div>

    <div class="flex flex-col gap-1.5">
      <div v-for="(group, groupIndex) in groups" :key="group.id" class="rounded-md border border-border">
        <button
          type="button"
          class="flex w-full items-center gap-2 px-2.5 py-2 text-left transition-colors hover:bg-surface-muted"
          :aria-expanded="isOpen(group.id) ? 'true' : 'false'"
          @click="toggleGroup(group.id)"
        >
          <span class="shrink-0 rounded bg-primary-soft px-1.5 py-0.5 text-[10px] font-semibold text-primary">
            {{ shortLabel(groupIndex) }}
          </span>
          <span class="min-w-0 flex-1 truncate text-xs text-text">{{ group.label }}</span>
          <span class="shrink-0 text-[11px] tabular-nums text-muted">
            {{ groupAnswered(group) }}/{{ group.questions.length }}
          </span>
          <span
            class="shrink-0 text-[10px] text-muted transition-transform duration-200"
            :class="isOpen(group.id) ? 'rotate-180' : ''"
            aria-hidden="true"
          >
            ▾
          </span>
        </button>
        <div v-show="isOpen(group.id)" class="border-t border-border px-2.5 py-2">
          <div class="grid grid-cols-5 gap-1.5">
            <button
              v-for="question in group.questions"
              :key="question.id"
              type="button"
              :data-qid="question.id"
              :title="`第 ${question.number} 题`"
              :aria-current="currentId === question.id ? 'true' : undefined"
              :class="cellClass(question.id)"
              @click="onCell(question.id)"
            >
              {{ question.number }}
              <span
                v-if="isFlagged(question.id)"
                class="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-warn"
                aria-hidden="true"
              />
            </button>
          </div>
        </div>
      </div>
    </div>

    <div class="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px] text-muted">
      <span class="flex items-center gap-1">
        <span class="h-2.5 w-2.5 rounded-full bg-primary" />已答
      </span>
      <span class="flex items-center gap-1">
        <span class="h-2.5 w-2.5 rounded-full border border-border bg-surface-muted" />未答
      </span>
      <span class="flex items-center gap-1">
        <span class="h-2.5 w-2.5 rounded-full border border-primary ring-1 ring-primary" />当前
      </span>
      <span class="flex items-center gap-1">
        <span class="h-1.5 w-1.5 rounded-full bg-warn" />标记
      </span>
    </div>
  </div>
</template>
