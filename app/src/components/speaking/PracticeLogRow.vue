<script setup lang="ts">
// 口语练习录音行：回放、时长、四项自评摘要与删除。父组件负责打开自评对话框与删除确认后的数据清理。
import { ElButton, ElTag } from 'element-plus'
import { SPEAKING_RATING_LABELS } from '@/models/exam'
import type { SpeakingPracticeLog } from '@/models/speaking-practice'

defineProps<{
  log: SpeakingPracticeLog
  /** 本条录音的临时对象 URL（由父组件创建与回收）。 */
  audioUrl: string
}>()

const emit = defineEmits<{
  rate: [logId: string]
  remove: [log: SpeakingPracticeLog]
}>()

function formatDuration(ms: number): string {
  const seconds = Math.round(ms / 1000)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

function ratingSummary(ratings: NonNullable<SpeakingPracticeLog['ratings']>): string {
  return (Object.keys(SPEAKING_RATING_LABELS) as Array<keyof typeof SPEAKING_RATING_LABELS>)
    .map((key) => `${SPEAKING_RATING_LABELS[key]} ${ratings[key]}`)
    .join(' · ')
}
</script>

<template>
  <div class="mt-3 rounded-control bg-surface-muted p-3">
    <p v-if="log.notes" class="mb-2 rounded-control bg-surface p-2 text-xs leading-5 text-muted">
      要点草稿：{{ log.notes }}
    </p>
    <audio v-if="audioUrl" class="w-full" controls :src="audioUrl" />
    <div class="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted">
      <el-tag size="small" type="info">{{ formatDuration(log.durationMs) }}</el-tag>
      <span v-if="log.ratings">{{ ratingSummary(log.ratings) }}</span>
      <el-button size="small" link type="primary" @click="emit('rate', log.id)">
        {{ log.ratings ? '修改自评' : '四项自评' }}
      </el-button>
      <el-button size="small" link type="danger" @click="emit('remove', log)">删除</el-button>
    </div>
  </div>
</template>
