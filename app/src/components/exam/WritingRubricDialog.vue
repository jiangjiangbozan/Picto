<script setup lang="ts">
// 写作 rubric 自评对话框：按官方四维度分组的自评条目勾选。只记录「做到了/没做到」，
// 不产出分数（产品红线：不做自动评分）；结果由父组件写入 attempt.rubric 并随作答落库。
import { ElButton, ElCheckbox, ElDialog, ElTag } from 'element-plus'
import { computed, ref, watch } from 'vue'
import {
  WRITING_DIMENSION_LABELS,
  WRITING_RUBRICS,
  type WritingDimension,
  type WritingTaskKind,
} from '@/core/writingRubric'

const props = defineProps<{
  visible: boolean
  taskKind: WritingTaskKind
  /** 已保存的勾选结果；打开对话框时回填。 */
  initialChecks?: Record<string, boolean>
}>()

const emit = defineEmits<{
  'update:visible': [value: boolean]
  save: [checks: Record<string, boolean>]
}>()

const checks = ref<Record<string, boolean>>({})

watch(
  () => props.visible,
  (visible) => {
    if (!visible) return
    // 每次打开从已保存结果回填（重建对象，避免对话框内改动直接写穿到 attempt）。
    const restored: Record<string, boolean> = {}
    for (const item of WRITING_RUBRICS[props.taskKind]) {
      restored[item.id] = props.initialChecks?.[item.id] === true
    }
    checks.value = restored
  },
  { immediate: true },
)

const items = computed(() => WRITING_RUBRICS[props.taskKind])
const dimensions = computed(() => Object.keys(WRITING_DIMENSION_LABELS) as WritingDimension[])
const checkedCount = computed(() => items.value.filter((item) => checks.value[item.id] === true).length)

function itemsOf(dimension: WritingDimension) {
  return items.value.filter((item) => item.dimension === dimension)
}

function save(): void {
  emit('save', { ...checks.value })
  emit('update:visible', false)
}
</script>

<template>
  <ElDialog
    :model-value="visible"
    title="写作自评清单"
    width="min(640px, 92vw)"
    @update:model-value="emit('update:visible', $event)"
  >
    <p class="mb-3 text-xs leading-5 text-muted">
      逐条核对「做到了/没做到」。这不是评分：达成率只反映自查进度，不等于 band；未达成条目就是修改方向。
    </p>
    <div class="mb-3 flex items-center justify-between text-xs text-muted">
      <span>已达成 <strong class="text-text">{{ checkedCount }}</strong> / {{ items.length }} 条</span>
      <el-button
        size="small"
        link
        @click="items.forEach((item) => (checks[item.id] = false))"
      >
        全部取消
      </el-button>
    </div>
    <div class="space-y-4">
      <div v-for="dimension in dimensions" :key="dimension">
        <p class="mb-2 flex items-center gap-2 text-sm font-semibold text-text">
          {{ WRITING_DIMENSION_LABELS[dimension] }}
          <el-tag size="small" type="info" round>
            {{ itemsOf(dimension).filter((item) => checks[item.id]).length }}/{{ itemsOf(dimension).length }}
          </el-tag>
        </p>
        <div class="space-y-1">
          <el-checkbox
            v-for="item in itemsOf(dimension)"
            :key="item.id"
            :model-value="checks[item.id] === true"
            class="mr-0 w-full items-start"
            @update:model-value="(value: boolean | string | number) => (checks[item.id] = value === true)"
          >
            <span class="text-sm leading-5 text-text">{{ item.text }}</span>
          </el-checkbox>
        </div>
      </div>
    </div>
    <template #footer>
      <el-button @click="emit('update:visible', false)">取消</el-button>
      <el-button type="primary" @click="save">保存自评</el-button>
    </template>
  </ElDialog>
</template>
