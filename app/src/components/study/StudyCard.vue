<script setup lang="ts">
// 背词卡片（PRD 4.3 线框 + 6.1 交互）：
// 正面只显示词形 / 音标 / 发音按钮与“先回忆再翻面”的提示，翻面后才揭示答案，
// 避免“看见中文后觉得熟悉”被当成成功回忆。
// 图像与助记为第 2 周内容，字段缺失时整块隐藏，不显示虚假占位；
// 未通过人工审核的词条在背面给出提示（PRD 5.4）。
// 上一张（只读回顾，不重复评分）与稍后（移到队尾）见 PRD 4.3 线框；
// 图片加载失败显示文案并隐藏破图，不影响学习（PRD 10.2）。
import { Headset } from '@element-plus/icons-vue'
import { ElButton, ElTag } from 'element-plus'
import { ref, watch } from 'vue'
import type { Grade, ImageFeedbackRating } from '@/models/learning'
import type { Entry } from '@/models/word-pack'

const props = defineProps<{
  entry: Entry
  flipped: boolean
  feedback: ImageFeedbackRating | null
  inNotebook: boolean
  /** 用户关闭图片（设置）或处于回顾模式时由父级控制。 */
  showImage: boolean
  reviewing: boolean
  canGoBack: boolean
  canPostpone: boolean
}>()
const emit = defineEmits<{
  flip: []
  grade: [grade: Grade]
  replay: []
  feedback: [rating: ImageFeedbackRating]
  addToNotebook: []
  previous: []
  postpone: []
  backToCurrent: []
}>()

function onGrade(grade: Grade): void {
  emit('grade', grade)
}

// 图片加载失败态：隐藏破图、显示文案；换词时重置。
const imageFailed = ref(false)
watch(
  () => props.entry.id,
  () => {
    imageFailed.value = false
  },
)
</script>

<template>
  <section class="rounded-xl border border-border bg-surface p-6 min-h-96 flex flex-col">
    <!-- 正面：先回忆再翻面 -->
    <div v-if="!flipped" class="flex flex-1 flex-col items-center justify-center gap-6">
      <div class="text-center space-y-2">
        <h2 class="text-4xl font-bold break-words">{{ entry.lemma }}</h2>
        <p v-if="entry.phonetic" class="text-muted">{{ entry.phonetic.uk ?? entry.phonetic.us }}</p>
      </div>

      <el-button :icon="Headset" aria-label="播放发音" @click="emit('replay')">播放发音</el-button>

      <p class="text-sm text-muted">先在脑中回忆它的意思</p>

      <el-button type="primary" size="large" class="px-10" @click="emit('flip')">显示答案</el-button>

      <!-- 上一张（只读回顾）/ 稍后（移到队尾），PRD 4.3 线框 -->
      <div class="flex w-full max-w-sm gap-2">
        <el-button class="flex-1" :disabled="!canGoBack" @click="emit('previous')">上一张</el-button>
        <el-button class="flex-1" :disabled="!canPostpone" @click="emit('postpone')">稍后</el-button>
      </div>
    </div>

    <!-- 背面：揭示答案并评分 -->
    <div v-else class="flex flex-1 flex-col gap-4">
      <div class="flex items-baseline gap-3 flex-wrap">
        <h2 class="text-3xl font-bold">{{ entry.lemma }}</h2>
        <span v-if="entry.phonetic" class="text-muted">{{ entry.phonetic.uk ?? entry.phonetic.us }}</span>
        <span class="text-muted">{{ entry.pos }}</span>
      </div>

      <p class="text-xl font-semibold">{{ entry.meaningZh }}</p>

      <el-tag v-if="entry.qualityStatus !== 'accepted'" type="warning" effect="light" class="self-start">
        内容待人工审核
      </el-tag>

      <!-- 场景图与帮助度反馈（PRD 7.1）：只有 A 组词条有图；用户可关图；反馈后显示已记录状态。 -->
      <div v-if="entry.imageFile && showImage" class="rounded-lg border border-border overflow-hidden">
        <img
          v-if="!imageFailed"
          :src="`/assets/images/${entry.imageFile}`"
          :alt="`${entry.lemma} 的场景记忆图`"
          class="w-full h-48 object-cover"
          loading="lazy"
          @error="imageFailed = true"
        />
        <p v-else class="flex h-48 items-center justify-center text-sm text-muted">
          图片加载失败，不影响学习
        </p>
        <div class="flex items-center gap-2 p-2 text-xs">
          <span class="text-muted">这张图对你有帮助吗？</span>
          <el-button
            size="small"
            :type="feedback === 'helpful' ? 'primary' : 'default'"
            :disabled="feedback === 'mismatched'"
            @click="emit('feedback', 'helpful')"
          >
            有帮助
          </el-button>
          <el-button
            size="small"
            :type="feedback === 'mismatched' ? 'danger' : 'default'"
            :disabled="feedback === 'helpful'"
            @click="emit('feedback', 'mismatched')"
          >
            不贴切
          </el-button>
          <span v-if="feedback" class="text-muted">已记录</span>
        </div>
      </div>

      <div v-if="entry.mnemonic" class="rounded-lg bg-primary-soft px-4 py-3 text-sm">
        {{ entry.mnemonic }}
      </div>

      <div v-if="entry.example" class="space-y-1">
        <p class="italic text-text">{{ entry.example }}</p>
        <p v-if="entry.exampleZh" class="text-sm text-muted">{{ entry.exampleZh }}</p>
      </div>

      <el-button
        class="self-start"
        size="small"
        :disabled="inNotebook"
        @click="emit('addToNotebook')"
      >
        {{ inNotebook ? '已在生词本' : '加入生词本' }}
      </el-button>

      <div v-if="reviewing" class="mt-auto flex flex-col gap-2 pt-4">
        <p class="rounded-lg bg-surface-muted px-3 py-2 text-xs text-muted">
          正在回顾上一张，不重复评分。
        </p>
        <el-button type="primary" class="self-start" @click="emit('backToCurrent')">回到当前题</el-button>
      </div>

      <div v-else class="mt-auto flex gap-2 pt-4">
        <el-button class="flex-1" type="danger" plain size="large" @click="onGrade(1)">
          忘记
        </el-button>
        <el-button class="flex-1" size="large" @click="onGrade(2)">认识</el-button>
        <el-button class="flex-1" type="primary" plain size="large" @click="onGrade(3)">秒懂</el-button>
      </div>
      <p class="text-center text-xs text-muted">快捷键：1 忘记 · 2 认识 · 3 秒懂 · R 重播发音</p>
    </div>
  </section>
</template>
