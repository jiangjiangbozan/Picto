<script setup lang="ts">
// 划线取词浮层：机考阅读与 PDF 阅读器共用。只展示查到的词条或未收录提示，
// 加入生词本的动作由父页的 composable 负责，组件不直接写数据库。
import { ElButton } from 'element-plus'
import type { SelectionLookup } from '@/composables/useTextSelectionLookup'

defineProps<{ lookup: SelectionLookup; busy: boolean }>()
const emit = defineEmits<{ add: []; close: [] }>()
</script>

<template>
  <div
    class="fixed bottom-24 left-4 z-30 w-72 rounded-card border border-border bg-surface p-3 shadow-float"
    role="dialog"
    aria-label="划线取词"
  >
    <p class="truncate text-sm font-semibold text-text">{{ lookup.text }}</p>
    <p v-if="lookup.entry" class="mt-1 text-xs leading-5 text-muted">
      {{ lookup.entry.lemma }} · {{ lookup.entry.pos }} · {{ lookup.entry.meaningZh }}
    </p>
    <p v-else class="mt-1 text-xs text-muted">词包里没有这个词，仍可加入生词本留待复盘</p>
    <div class="mt-2 flex items-center gap-2">
      <el-button size="small" type="primary" :loading="busy" @click="emit('add')">加入生词本</el-button>
      <el-button size="small" text @click="emit('close')">关闭</el-button>
    </div>
  </div>
</template>
