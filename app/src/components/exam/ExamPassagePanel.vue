<script setup lang="ts">
// 阅读分屏左侧：文章正文，段落带 A/B/C 标号，便于标题匹配题与定位题对照。
// 生词高亮（P2）：正文里命中「生词本」的词用 <mark> 标出——读者扫一眼就知道哪些是记过的词，
// 命中口径见 core/highlight（精确匹配 + 复数去尾 s，不做词形还原）。
import { computed } from 'vue'
import { splitWithHighlights } from '@/core/highlight'
import type { ExamPassage } from '@/models/exam'

const props = defineProps<{
  passage: ExamPassage
  /** 生词本词集（已小写归一）；为空集时不高亮，保持原渲染路径。 */
  highlightWords?: Set<string>
}>()

const paragraphSegments = computed(() => {
  if (!props.highlightWords || props.highlightWords.size === 0) return null
  return props.passage.paragraphs.map((paragraph) => splitWithHighlights(paragraph, props.highlightWords ?? new Set()))
})
</script>

<template>
  <article class="overflow-hidden rounded-card border border-border bg-surface shadow-card">
    <header class="border-b border-border bg-surface-muted px-4 py-3">
      <h3 class="text-sm font-semibold text-text">{{ passage.title }}</h3>
    </header>
    <div class="max-h-none space-y-3 px-4 py-3 lg:max-h-[calc(100vh-11rem)] lg:overflow-y-auto">
      <div v-for="(paragraph, index) in passage.paragraphs" :key="index" class="flex gap-3">
        <span class="mt-0.5 w-4 shrink-0 text-xs font-bold text-primary">
          {{ String.fromCharCode(65 + index) }}
        </span>
        <!-- 高亮路径与纯文本路径分开渲染，避免未启用高亮时多拆一轮字符串 -->
        <p v-if="paragraphSegments" class="flex-1 exam-text text-text">
          <template v-for="(segment, segIndex) in paragraphSegments[index]" :key="segIndex">
            <mark
              v-if="segment.hit"
              class="rounded bg-primary-soft px-0.5 text-text"
            >{{ segment.text }}</mark>
            <template v-else>{{ segment.text }}</template>
          </template>
        </p>
        <p v-else class="flex-1 exam-text text-text">{{ paragraph }}</p>
      </div>
    </div>
  </article>
</template>
