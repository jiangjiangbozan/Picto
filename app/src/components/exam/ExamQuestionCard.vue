<script setup lang="ts">
// 单题渲染：按题型给出机考式作答控件（选项按钮 / 填空 / 写作与口语记录框）。
// 只负责展示与回传作答原文，判分与归一化由 core/exam 负责。
import { computed } from 'vue'
import { ElInput } from 'element-plus'
import type { ExamQuestion } from '@/models/exam'
import { JUDGEMENT_OPTIONS, OPINION_OPTIONS, countWords } from '@/core/exam'
import { buildChoices } from '@/core/examChoice'
import type { ChoiceItem } from '@/core/examChoice'

const props = defineProps<{
  question: ExamQuestion
  partOptions?: string[]
  response: string
  readonly?: boolean
}>()

const emit = defineEmits<{ 'update:response': [value: string] }>()

const CHOICE_KINDS = new Set(['single-choice', 'matching', 'true-false-not-given', 'yes-no-not-given'])

const isChoice = computed(() => CHOICE_KINDS.has(props.question.kind))
const isBlank = computed(() => props.question.kind === 'fill-blank')
const isWriting = computed(() => props.question.kind === 'essay')
const wordCount = computed(() => countWords(props.response))

const choices = computed<ChoiceItem[]>(() => {
  const kind = props.question.kind
  if (kind === 'true-false-not-given') return JUDGEMENT_OPTIONS.map((item) => ({ key: item, text: item }))
  if (kind === 'yes-no-not-given') return OPINION_OPTIONS.map((item) => ({ key: item, text: item }))
  return buildChoices(props.question.options ?? props.partOptions ?? [])
})

function pick(key: string): void {
  if (props.readonly) return
  emit('update:response', key)
}

function onInput(value: string): void {
  emit('update:response', value)
}

const blankPlaceholder = computed(() =>
  isWriting.value ? 'Write your answer here.' : 'Type your answer',
)
</script>

<template>
  <div class="rounded-card border border-border bg-surface p-4 shadow-card transition-shadow duration-200 hover:shadow-pop">
    <div class="flex items-start gap-3">
      <span
        class="mt-0.5 inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full bg-primary-soft px-1.5 text-xs font-bold tabular-nums text-primary"
      >
        {{ question.number }}
      </span>
      <p class="flex-1 exam-text text-text">{{ question.prompt }}</p>
    </div>

    <div v-if="isChoice" class="mt-3 grid gap-2 sm:grid-cols-2">
      <button
        v-for="item in choices"
        :key="item.key"
        type="button"
        class="flex items-start gap-2 rounded-control border px-3 py-2 text-left exam-text-sm transition-all duration-150"
        :class="
          response === item.key
            ? 'border-primary bg-primary-soft font-medium text-text shadow-card'
            : 'border-border bg-surface text-text hover:border-primary hover:bg-primary-soft/40'
        "
        @click="pick(item.key)"
      >
        <span
          class="mt-0.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full border text-[11px] font-bold"
          :class="response === item.key ? 'border-primary-fill bg-primary-fill text-on-primary' : 'border-border text-muted'"
        >
          {{ item.key }}
        </span>
        <span class="flex-1 leading-relaxed">{{ item.text }}</span>
      </button>
    </div>

    <div v-else-if="isBlank" class="mt-3">
      <ElInput
        :model-value="response"
        :disabled="readonly"
        placeholder="Type your answer"
        clearable
        @update:model-value="onInput"
      />
    </div>

    <div v-else class="mt-3">
      <ElInput
        :model-value="response"
        type="textarea"
        :autosize="{ minRows: isWriting ? 8 : 4, maxRows: 18 }"
        :placeholder="blankPlaceholder"
        :disabled="readonly"
        @update:model-value="onInput"
      />
      <p class="mt-1 text-xs text-muted">
        {{ wordCount }} 词
        <template v-if="question.minWords">（不少于 {{ question.minWords }} 词）</template>
        <span v-if="!isWriting"> · 仅记录作答，不自动评分</span>
      </p>
    </div>

    <ul v-if="question.bullets?.length" class="mt-2 list-disc space-y-1 pl-5 text-xs text-muted">
      <li v-for="bullet in question.bullets" :key="bullet">{{ bullet }}</li>
    </ul>
  </div>
</template>
