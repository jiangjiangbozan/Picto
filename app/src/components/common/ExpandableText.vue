<script setup lang="ts">
/**
 * @description 长文本展开/收起：词源记忆、助记等长内容默认收起，避免学习卡过高；
 * 点击展开后展示完整文本。词包数据已通过 scripts/audit-mnemonics.mjs 清理，
 * UI 不再需要在展示层掩盖截断标记。
 */
import { computed, ref } from 'vue'
import { ElButton } from 'element-plus'

const props = withDefaults(
  defineProps<{
    text: string
    /** 超过这个字符数才提供展开按钮，短文本直接完整显示。 */
    threshold?: number
    /** 收起时最多显示几行。 */
    lines?: number
  }>(),
  { threshold: 140, lines: 4 },
)

const expanded = ref(false)

/** 词包内容已完整，直接展示原文。 */
const displayText = computed(() => props.text.trim())
const isLong = computed(() => displayText.value.length > props.threshold || displayText.value.includes('\n'))
const collapsed = computed(() => isLong.value && !expanded.value)
</script>

<template>
  <div class="space-y-2">
    <p
      class="whitespace-pre-line break-words"
      :class="{ 'expandable-text--collapsed': collapsed }"
      :style="collapsed ? { '--expandable-lines': String(lines) } : undefined"
    >
      {{ displayText }}
    </p>
    <el-button v-if="isLong" link type="primary" size="small" :aria-expanded="expanded" @click="expanded = !expanded">
      {{ expanded ? '收起词源' : '展开完整词源' }}
    </el-button>
  </div>
</template>

<style scoped>
.expandable-text--collapsed {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: var(--expandable-lines, 4);
  overflow: hidden;
}
</style>
