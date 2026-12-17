<script setup lang="ts">
// @description 写作 Task 1 配图绑定：给导入套题的写作题挂一张本机图片（图表/地图/流程图的截图）。
// 需求背景：表格导入只有题干文本，Task 1 的图看不全就无法练；配图以 Blob 存 examAssets，
// 题目只保存 assetId，题干与图分开维护。
import { computed, ref, watch } from 'vue'
import { ElButton, ElDialog, ElMessage, ElTag } from 'element-plus'
import type { ExamPaper, ExamQuestion } from '@/models/exam'
import { examService } from '@/services/examService'

const props = defineProps<{
  modelValue: boolean
  paperId: string
  paperTitle: string
}>()

const emit = defineEmits<{ 'update:modelValue': [value: boolean]; bound: [] }>()

const loading = ref(false)
const savingQuestionId = ref('')
const paper = ref<ExamPaper | null>(null)
const fileInput = ref<HTMLInputElement | null>(null)
const pendingQuestionId = ref('')

/** 写作分项里的 essay 题，按卷面顺序；Task 序号即列表顺序。 */
const essayQuestions = computed<ExamQuestion[]>(() =>
  (paper.value?.sections ?? [])
    .filter((section) => section.module === 'writing')
    .flatMap((section) => section.parts.flatMap((part) => part.questions))
    .filter((question) => question.kind === 'essay'),
)

async function load(): Promise<void> {
  if (!props.paperId) return
  loading.value = true
  try {
    paper.value = await examService.loadPaper(props.paperId)
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '读取套题失败')
  } finally {
    loading.value = false
  }
}

function pickFile(questionId: string): void {
  pendingQuestionId.value = questionId
  fileInput.value?.click()
}

async function onFileChange(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  const questionId = pendingQuestionId.value
  pendingQuestionId.value = ''
  if (!file || !questionId) return
  savingQuestionId.value = questionId
  try {
    await examService.bindImage(props.paperId, questionId, file)
    ElMessage.success('配图已绑定')
    emit('bound')
    await load()
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '配图绑定失败')
  } finally {
    savingQuestionId.value = ''
  }
}

async function removeImage(questionId: string): Promise<void> {
  savingQuestionId.value = questionId
  try {
    await examService.removeImage(props.paperId, questionId)
    ElMessage.success('配图已移除')
    emit('bound')
    await load()
  } catch (error) {
    ElMessage.error(error instanceof Error ? error.message : '移除失败')
  } finally {
    savingQuestionId.value = ''
  }
}

watch(
  () => props.modelValue,
  (visible) => {
    if (visible) void load()
  },
)
</script>

<template>
  <ElDialog
    :model-value="modelValue"
    :title="`绑定写作配图 · ${paperTitle}`"
    width="640px"
    @update:model-value="(value: boolean) => emit('update:modelValue', value)"
  >
    <p class="text-xs text-muted">
      图片只存本机。建议上传原书 Task 1 的图表截图（PNG/JPEG/WebP，单张 ≤ 8MB）；表格式题库无法携带图片，只能在这里补。
    </p>
    <p v-if="loading" class="mt-3 text-sm text-muted">正在读取…</p>
    <p v-else-if="essayQuestions.length === 0" class="mt-3 text-sm text-muted">这套题没有写作任务。</p>
    <ul v-else class="mt-3 divide-y divide-divider">
      <li v-for="(question, index) in essayQuestions" :key="question.id" class="flex flex-wrap items-center gap-2 py-2">
        <div class="min-w-0 flex-1">
          <p class="truncate text-sm text-text">Task {{ index + 1 }} · {{ question.prompt }}</p>
          <p class="mt-1 text-xs text-muted">
            <template v-if="question.imageAssetId">
              <ElTag size="small" type="success">已绑定配图</ElTag>
            </template>
            <template v-else>未绑定配图</template>
          </p>
        </div>
        <ElButton size="small" :loading="savingQuestionId === question.id" @click="pickFile(question.id)">
          {{ question.imageAssetId ? '更换图片' : '上传图片' }}
        </ElButton>
        <ElButton
          v-if="question.imageAssetId"
          size="small"
          text
          type="danger"
          :loading="savingQuestionId === question.id"
          @click="removeImage(question.id)"
        >
          移除
        </ElButton>
      </li>
    </ul>
    <input ref="fileInput" type="file" accept="image/png,image/jpeg,image/webp,image/gif" class="hidden" @change="onFileChange" />
  </ElDialog>
</template>
