<script setup lang="ts">
// 同义替换历史与薄弱组：日志是只追加的，UI 只读；旧日志没有快照时按 groupId 回查当前组，
// 自制组被删除后显示「已删除的替换组」，不伪装成还能重练。
import { ElButton, ElDialog, ElRadioButton, ElRadioGroup, ElTag } from 'element-plus'
import { computed, ref, watch } from 'vue'
import { synonymService } from '@/services/synonymService'
import type { SynonymGroup, SynonymLog } from '@/models/synonym'
import { formatClock, formatMonthDay } from '@/utils/datetime'

const props = defineProps<{
  modelValue: boolean
  groups: SynonymGroup[]
}>()

const emit = defineEmits<{
  'update:modelValue': [value: boolean]
  retry: [groups: SynonymGroup[]]
}>()

type HistoryFilter = 'all' | 'wrong'

interface HistoryRow {
  log: SynonymLog
  prompt: string
  answer: string
  meaningZh: string
  deleted: boolean
}

interface WeakGroup {
  id: string
  prompt: string
  answer: string
  attempts: number
  correct: number
  accuracy: number
  deleted: boolean
}

const logs = ref<SynonymLog[]>([])
const loading = ref(false)
const error = ref('')
const filter = ref<HistoryFilter>('all')

const groupMap = computed(() => new Map(props.groups.map((group) => [group.id, group])))

const rows = computed<HistoryRow[]>(() =>
  logs.value.map((log) => {
    const group = groupMap.value.get(log.groupId)
    const prompt = log.prompt ?? group?.prompt ?? '已删除的替换组'
    const answer = log.answer ?? group?.answer ?? '—'
    return {
      log,
      prompt,
      answer,
      meaningZh: log.meaningZh ?? group?.meaningZh ?? '',
      deleted: group === undefined,
    }
  }),
)

const visibleRows = computed(() =>
  filter.value === 'wrong' ? rows.value.filter((row) => !row.log.correct) : rows.value,
)

const weakGroups = computed<WeakGroup[]>(() => {
  const stats = new Map<string, WeakGroup>()
  for (const log of logs.value) {
    const group = groupMap.value.get(log.groupId)
    const current = stats.get(log.groupId) ?? {
      id: log.groupId,
      prompt: log.prompt ?? group?.prompt ?? '已删除的替换组',
      answer: log.answer ?? group?.answer ?? '—',
      attempts: 0,
      correct: 0,
      accuracy: 0,
      deleted: group === undefined,
    }
    current.attempts += 1
    if (log.correct) current.correct += 1
    stats.set(log.groupId, current)
  }
  return [...stats.values()]
    .map((item) => ({ ...item, accuracy: Math.round((item.correct / item.attempts) * 100) }))
    .filter((item) => item.accuracy < 100 && !item.deleted)
    .sort((left, right) => left.accuracy - right.accuracy || right.attempts - left.attempts)
    .slice(0, 8)
})

async function load(): Promise<void> {
  loading.value = true
  error.value = ''
  try {
    logs.value = await synonymService.listRecent(100)
  } catch (err: unknown) {
    error.value = err instanceof Error ? err.message : '练习历史加载失败'
  } finally {
    loading.value = false
  }
}

watch(
  () => props.modelValue,
  (visible) => {
    if (visible) void load()
  },
)

function retryGroup(id: string): void {
  const group = groupMap.value.get(id)
  if (group) emit('retry', [group])
}

function retryWeak(): void {
  const groups = weakGroups.value
    .map((item) => groupMap.value.get(item.id))
    .filter((group): group is SynonymGroup => group !== undefined)
  if (groups.length > 0) emit('retry', groups)
}

function close(): void {
  emit('update:modelValue', false)
}
</script>

<template>
  <ElDialog :model-value="modelValue" title="同义替换练习历史" width="min(680px, 94vw)" @update:model-value="emit('update:modelValue', $event)">
    <p class="mb-3 text-xs leading-5 text-muted">
      历史按作答时间倒序；旧记录没有题面快照时按当前组回查，自制组被删除后会显示「已删除的替换组」。
    </p>
    <p v-if="loading" class="text-sm text-muted">正在读取历史…</p>
    <p v-else-if="error" class="rounded-control bg-danger-soft p-3 text-sm text-danger">{{ error }}</p>
    <template v-else>
      <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
        <ElRadioGroup v-model="filter" size="small">
          <ElRadioButton value="all">全部 {{ rows.length }}</ElRadioButton>
          <ElRadioButton value="wrong">只看错题 {{ rows.filter((row) => !row.log.correct).length }}</ElRadioButton>
        </ElRadioGroup>
        <ElButton v-if="weakGroups.length > 0" size="small" type="primary" plain @click="retryWeak">
          重练薄弱组（{{ weakGroups.length }}）
        </ElButton>
      </div>

      <section v-if="weakGroups.length > 0" class="mb-4 rounded-control bg-surface-muted p-3">
        <h3 class="mb-2 text-sm font-semibold text-text">薄弱组</h3>
        <div class="space-y-1">
          <div v-for="item in weakGroups" :key="item.id" class="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span class="min-w-0 truncate text-text">
              {{ item.prompt }} → {{ item.answer }}
              <span class="text-muted">· {{ item.correct }}/{{ item.attempts }} 对</span>
            </span>
            <span class="flex items-center gap-2">
              <ElTag size="small" type="danger" effect="light">{{ item.accuracy }}%</ElTag>
              <ElButton v-if="!item.deleted" size="small" link type="primary" @click="retryGroup(item.id)">重练</ElButton>
              <ElTag v-else size="small" type="info" effect="plain">组已删除</ElTag>
            </span>
          </div>
        </div>
      </section>

      <p v-if="visibleRows.length === 0" class="text-sm text-muted">还没有练习记录；完成一轮同义替换后会出现在这里。</p>
      <div v-else class="max-h-[52vh] space-y-2 overflow-y-auto pr-1">
        <article v-for="row in visibleRows" :key="row.log.id" class="rounded-control border border-border p-3 text-sm">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <span class="min-w-0 truncate text-text">
              {{ row.prompt }} → <strong class="text-success">{{ row.answer }}</strong>
              <span v-if="row.meaningZh" class="text-muted">（{{ row.meaningZh }}）</span>
            </span>
            <ElTag size="small" :type="row.log.correct ? 'success' : 'danger'" effect="light">
              {{ row.log.correct ? '答对' : '答错' }}
            </ElTag>
          </div>
          <p class="mt-1 text-xs text-muted">
            你选了「{{ row.log.chosen }}」 · {{ formatMonthDay(row.log.createdAt) }} {{ formatClock(row.log.createdAt) }}
            <span v-if="row.deleted"> · 已删除的替换组</span>
          </p>
        </article>
      </div>
    </template>
    <template #footer>
      <ElButton @click="close">关闭</ElButton>
    </template>
  </ElDialog>
</template>
