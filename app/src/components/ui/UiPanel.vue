<script setup lang="ts">
/**
 * @description 全站通用面板容器：统一圆角、描边、留白与克制的悬浮反馈。
 * 只负责容器观感，业务内容由插槽提供。
 */
withDefaults(
  defineProps<{
    padded?: boolean
    hoverable?: boolean
  }>(),
  { padded: true, hoverable: false },
)
</script>

<template>
  <section
    class="rounded-card border border-border bg-surface"
    :class="[
      padded ? 'p-5' : '',
      hoverable
        ? 'transition-transform ease-out [transition-duration:var(--duration-fast)] hover:-translate-y-0.5'
        : '',
    ]"
  >
    <slot />
  </section>
</template>
