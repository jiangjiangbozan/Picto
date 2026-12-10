<script setup lang="ts">
/**
 * @description 区块标题原语：标题、可选说明与右侧操作插槽，统一全站层级与间距。
 */
defineProps<{
  title: string
  description?: string
}>()
</script>

<template>
  <div class="mb-4 flex flex-wrap items-baseline justify-between gap-2">
    <div class="min-w-0">
      <h2 class="text-base font-semibold text-text">{{ title }}</h2>
      <p v-if="description" class="mt-0.5 text-xs text-muted">{{ description }}</p>
    </div>
    <slot name="actions" />
  </div>
</template>
