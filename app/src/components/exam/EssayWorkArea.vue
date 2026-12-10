<script setup lang="ts">
// 写作工作区（从 ExamRunView 拆出，P5）：essay 题 = 配图 + 题卡 + 离线体检 + 自评清单 + 存一稿。
// 拆分边界：只搬渲染与自评对话框状态，作答数据仍由父组件权威持有（response 双向、存稿/自评上抛）。
import { ElButton } from 'element-plus'
import { computed, ref } from 'vue'
import ExamTaskImage from '@/components/exam/ExamTaskImage.vue'
import ExamQuestionCard from '@/components/exam/ExamQuestionCard.vue'
import WritingCheckPanel from '@/components/exam/WritingCheckPanel.vue'
import WritingRubricDialog from '@/components/exam/WritingRubricDialog.vue'
import { summarizeRubric } from '@/core/writingRubric'
import type { ExamQuestion } from '@/models/exam'

const props = defineProps<{
  question: ExamQuestion
  /** 本分项内 essay 的序号（1=Task1，2=Task2），决定体检与自评条目口径。 */
  taskIndex: 1 | 2
  response: string
  /** 已存稿数（父组件权威持有 essayDrafts，这里只展示）。 */
  draftCount: number
  rubricChecks?: Record<string, boolean>
}>()

const emit = defineEmits<{
  'update:response': [value: string]
  saveRubric: [checks: Record<string, boolean>]
  saveDraft: []
}>()

const rubricVisible = ref(false)
const taskKind = computed(() => (props.taskIndex === 1 ? 'task1' : 'task2'))

/** 已自评摘要（X/Y 条达成）；未自评返回空串由模板隐藏。 */
const rubricSummaryText = computed(() => {
  if (!props.rubricChecks) return ''
  const summary = summarizeRubric(taskKind.value, props.rubricChecks)
  const checked = summary.byDimension.reduce((sum, item) => sum + item.checked, 0)
  const total = summary.byDimension.reduce((sum, item) => sum + item.total, 0)
  return `${checked}/${total} 条达成`
})

function onSaveRubric(checks: Record<string, boolean>): void {
  emit('saveRubric', checks)
}
</script>

<template>
  <div>
    <ExamTaskImage v-if="question.imageAssetId" :asset-id="question.imageAssetId" />
    <ExamQuestionCard :question="question" :response="response" @update:response="emit('update:response', $event)" />
    <WritingCheckPanel :text="response" :task-index="taskIndex" :min-words="question.minWords" />
    <div class="mt-2 flex flex-wrap items-center gap-2">
      <ElButton size="small" @click="rubricVisible = true">自评清单</ElButton>
      <ElButton size="small" plain @click="emit('saveDraft')">
        存一稿{{ draftCount > 0 ? `（已 ${draftCount} 稿）` : '' }}
      </ElButton>
      <span v-if="rubricChecks" class="text-xs text-muted">已自评（{{ rubricSummaryText }}）</span>
      <span v-else class="text-xs text-muted">按四项评分维度逐条自查，不打分</span>
    </div>

    <WritingRubricDialog
      :visible="rubricVisible"
      :task-kind="taskKind"
      :initial-checks="rubricChecks"
      @update:visible="rubricVisible = $event"
      @save="onSaveRubric"
    />
  </div>
</template>
