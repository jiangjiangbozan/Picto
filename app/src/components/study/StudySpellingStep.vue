<script setup lang="ts">
/**
 * @description 拼写输出阶段：只给中文释义与长度提示，要求主动写出英文单词。
 * 判分在 store 中完成；本组件不直接比较答案，避免 UI 与 SRS 口径分裂。
 */
import { ElButton, ElInput } from 'element-plus'
import { computed, nextTick, onMounted, ref } from 'vue'
import type { Entry } from '@/models/word-pack'

const props = defineProps<{
  entry: Entry
  disabled?: boolean
}>()

const emit = defineEmits<{
  submit: [answer: string]
}>()

const answer = ref('')
const inputRef = ref<InstanceType<typeof ElInput> | null>(null)

/**
 * 拼写阶段不能出现原词：释义里偶尔带 `(= lemma)` 或英文同形提示，
 * 这里把这些片段隐藏掉；只保留中文语义，避免把答案直接送到学习者眼前。
 */
const displayMeaning = computed(() => {
  let text = props.entry.meaningZh
  const terms = [props.entry.lemma, ...props.entry.variants]
    .filter((term) => term.trim() !== '')
    .sort((left, right) => right.length - left.length)
  for (const term of terms) {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    text = text
      .replace(new RegExp(`\\(\\s*=\\s*${escaped}\\s*\\)`, 'gi'), '')
      .replace(new RegExp(escaped, 'gi'), '该词')
  }
  return text.replace(/\s{2,}/g, ' ').trim()
})

onMounted(() => {
  void nextTick(() => inputRef.value?.focus())
})

function submit(): void {
  if (props.disabled || !answer.value.trim()) return
  emit('submit', answer.value)
  answer.value = ''
}
</script>

<template>
  <section class="rounded-3xl border border-border bg-surface p-6 shadow-pop">
    <div class="mb-6 space-y-2 text-center">
      <p class="text-xs font-semibold uppercase tracking-[0.2em] text-primary">拼写输出</p>
      <p class="text-2xl font-semibold text-text">{{ displayMeaning }}</p>
      <p v-if="entry.pos" class="text-sm text-muted">{{ entry.pos }}</p>
      <p class="text-sm text-muted">共 {{ entry.lemma.length }} 个字母，凭记忆写出英文单词</p>
    </div>

    <div class="mx-auto flex max-w-lg flex-col gap-3">
      <el-input
        ref="inputRef"
        v-model="answer"
        size="large"
        placeholder="输入英文单词"
        autocomplete="off"
        autocapitalize="off"
        spellcheck="false"
        :disabled="disabled"
        @keydown.enter.prevent="submit"
      />
      <el-button type="primary" size="large" round :disabled="disabled || !answer.trim()" @click="submit">
        提交拼写
      </el-button>
      <p class="text-center text-xs text-muted">按 Enter 提交；答错会立即结束本词周期并按“忘记”排期</p>
    </div>
  </section>
</template>
