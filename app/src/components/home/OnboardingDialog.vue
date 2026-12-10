<script setup lang="ts">
// 新手引导（P2）：首次打开时给非技术用户一条「三步就能开始」的最短路径，
// 只出现一次（跳过也算完成，不再打扰）。不阻塞学习：所有步骤都可以以后再做。
import { ElButton, ElDialog } from 'element-plus'
import { RouterLink } from 'vue-router'

const emit = defineEmits<{
  finish: []
}>()

const steps = [
  { title: '选择词书', text: '打开「词书」：内置《雅思词汇真经》可直接开始，也可以导入你自己的 Excel/PDF 词书。' },
  { title: '设定目标（可选）', text: '在「设置」里填写考试日期与目标分，首页会按剩余天数反推每日新词量。' },
  { title: '开始第一张卡', text: '回到首页点「开始今日学习」，两次点击内就能看到第一张记忆卡。' },
]
</script>

<template>
  <ElDialog
    model-value
    title="欢迎使用 Picto"
    width="min(480px, 92vw)"
    :close-on-click-modal="false"
    @update:model-value="emit('finish')"
  >
    <p class="mb-4 text-sm text-muted">
      所有数据只存在你自己的浏览器里，没有账号、不上传记录。开始前只需要三步：
    </p>
    <ol class="space-y-3">
      <li v-for="(step, index) in steps" :key="step.title" class="flex gap-3">
        <span class="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary-soft text-sm font-bold text-primary">
          {{ index + 1 }}
        </span>
        <div>
          <p class="text-sm font-semibold text-text">{{ step.title }}</p>
          <p class="mt-0.5 text-xs leading-5 text-muted">{{ step.text }}</p>
        </div>
      </li>
    </ol>
    <template #footer>
      <RouterLink to="/words" class="no-underline">
        <el-button type="primary" @click="emit('finish')">去词书看看</el-button>
      </RouterLink>
      <el-button @click="emit('finish')">跳过，直接开始</el-button>
    </template>
  </ElDialog>
</template>
