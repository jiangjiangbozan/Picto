<script setup lang="ts">
// 背词卡片（PRD 4.3 线框 + 6.1 交互）：
// 正面只显示词形 / 音标 / 发音按钮与“先回忆再翻面”的提示，翻面后才揭示答案，
// 避免“看见中文后觉得熟悉”被当成成功回忆。
// 图像与助记为第 2 周内容，字段缺失时整块隐藏，不显示虚假占位；
// 未通过人工审核的词条在背面给出提示（PRD 5.4）。
import type { Grade } from '@/models/learning'
import type { Entry } from '@/models/word-pack'

defineProps<{ entry: Entry; flipped: boolean }>()
const emit = defineEmits<{ flip: []; grade: [grade: Grade]; replay: [] }>()

function onGrade(grade: Grade): void {
  emit('grade', grade)
}
</script>

<template>
  <section class="rounded-xl border border-border bg-surface p-6 min-h-96 flex flex-col">
    <!-- 正面：先回忆再翻面 -->
    <div v-if="!flipped" class="flex flex-1 flex-col items-center justify-center gap-6">
      <div class="text-center space-y-2">
        <h2 class="text-4xl font-bold break-words">{{ entry.lemma }}</h2>
        <p v-if="entry.phonetic" class="text-muted">{{ entry.phonetic.uk ?? entry.phonetic.us }}</p>
      </div>

      <button
        type="button"
        class="rounded-lg border border-border bg-surface-muted px-4 py-2 text-sm text-text transition-colors duration-200 hover:border-primary"
        aria-label="播放发音"
        @click="emit('replay')"
      >
        播放发音
      </button>

      <p class="text-sm text-muted">先在脑中回忆它的意思</p>

      <button
        type="button"
        class="rounded-xl bg-primary px-8 py-3 text-base font-semibold text-white transition-colors duration-200 hover:bg-primary-hover"
        @click="emit('flip')"
      >
        显示答案
      </button>
    </div>

    <!-- 背面：揭示答案并评分 -->
    <div v-else class="flex flex-1 flex-col gap-4">
      <div class="flex items-baseline gap-3 flex-wrap">
        <h2 class="text-3xl font-bold">{{ entry.lemma }}</h2>
        <span v-if="entry.phonetic" class="text-muted">{{ entry.phonetic.uk ?? entry.phonetic.us }}</span>
        <span class="text-muted">{{ entry.pos }}</span>
      </div>

      <p class="text-xl font-semibold">{{ entry.meaningZh }}</p>

      <div v-if="entry.qualityStatus !== 'accepted'" class="self-start rounded-full bg-warn/15 px-3 py-1 text-xs text-warn">
        内容待人工审核
      </div>

      <!-- 场景图与助记：第 2 周加入；字段缺失时整块隐藏（PRD 6.1）。 -->
      <div v-if="entry.imageFile" class="rounded-lg border border-border overflow-hidden">
        <img
          :src="`/assets/images/${entry.imageFile}`"
          :alt="`${entry.lemma} 的场景记忆图`"
          class="w-full h-48 object-cover"
          loading="lazy"
        />
        <div class="flex gap-2 p-2">
          <button type="button" class="rounded-md border border-border px-2 py-1 text-xs text-text">
            图片有帮助
          </button>
          <button type="button" class="rounded-md border border-border px-2 py-1 text-xs text-text">
            不贴切
          </button>
        </div>
      </div>

      <div v-if="entry.mnemonic" class="rounded-lg bg-primary-soft px-4 py-3 text-sm">
        {{ entry.mnemonic }}
      </div>

      <div v-if="entry.example" class="space-y-1">
        <p class="italic text-text">{{ entry.example }}</p>
        <p v-if="entry.exampleZh" class="text-sm text-muted">{{ entry.exampleZh }}</p>
      </div>

      <div class="mt-auto flex gap-2 pt-4">
        <button
          type="button"
          class="flex-1 rounded-lg border border-danger bg-danger-soft px-3 py-2.5 text-sm font-semibold text-danger transition-colors duration-200 hover:border-danger"
          @click="onGrade(1)"
        >
          忘记<br /><span class="font-normal text-xs">Again</span>
        </button>
        <button
          type="button"
          class="flex-1 rounded-lg border border-border bg-surface-muted px-3 py-2.5 text-sm font-semibold text-text transition-colors duration-200 hover:border-primary"
          @click="onGrade(2)"
        >
          认识<br /><span class="font-normal text-xs">Good</span>
        </button>
        <button
          type="button"
          class="flex-1 rounded-lg border border-primary bg-primary-soft px-3 py-2.5 text-sm font-semibold text-primary transition-colors duration-200 hover:bg-primary/20"
          @click="onGrade(3)"
        >
          秒懂<br /><span class="font-normal text-xs">Easy</span>
        </button>
      </div>
      <p class="text-center text-xs text-muted">快捷键：1 忘记 · 2 认识 · 3 秒懂 · R 重播发音</p>
    </div>
  </section>
</template>
