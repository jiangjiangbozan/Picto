<script setup lang="ts">
/**
 * @description 复现阶段四选一：词形题给中文释义选拼写，词义题给英文词形选释义。
 * 选项由 core/studyQuestions 从本地词库生成；本组件只负责展示与提交，不自行判分。
 */
import type { StudyChoiceQuestion } from '@/core/studyQuestions'

defineProps<{
  question: StudyChoiceQuestion
  /** 题干补充信息：词形题显示词性，词义题显示音标。 */
  disabled?: boolean
}>()

const emit = defineEmits<{
  choose: [index: number]
}>()

function optionLetter(index: number): string {
  return String.fromCharCode(65 + index)
}

function onChoose(index: number): void {
  emit('choose', index)
}
</script>

<template>
  <section class="rounded-panel border border-border bg-surface p-6 shadow-pop">
    <div class="mb-6 space-y-2 text-center">
      <p class="text-xs font-semibold uppercase tracking-[0.2em] text-primary">
        {{ question.stage === 'form' ? '词形辨析' : '词义辨析' }}
      </p>
      <h2 class="text-3xl font-bold break-words text-text">{{ question.prompt }}</h2>
      <p v-if="question.promptHint" class="font-mono text-sm text-muted">{{ question.promptHint }}</p>
      <p class="text-sm text-muted">
        {{ question.stage === 'form' ? '选出拼写正确的单词' : '选出最接近的释义' }}
      </p>
    </div>

    <div class="grid gap-3 sm:grid-cols-2">
      <button
        v-for="(option, index) in question.options"
        :key="`${index}-${option}`"
        type="button"
        class="flex min-h-16 items-center gap-3 rounded-card border border-border bg-surface-muted px-4 py-3 text-left text-base font-semibold text-text transition-all duration-150 hover:-translate-y-0.5 hover:border-primary/50 hover:shadow-card disabled:cursor-not-allowed disabled:opacity-60"
        :disabled="disabled"
        @click="onChoose(index)"
      >
        <span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface text-xs font-bold text-primary">
          {{ optionLetter(index) }}
        </span>
        <span class="min-w-0 break-words">{{ option }}</span>
      </button>
    </div>

    <p class="mt-5 text-center text-xs text-muted">快捷键：1–{{ question.options.length }} 选择</p>
  </section>
</template>
