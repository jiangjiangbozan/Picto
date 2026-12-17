<script setup lang="ts">
// 启动覆盖层：接住 index.html 内联 splash，显示真实阶段与进度。
// 设计约束：低干扰、无装饰动画；进度只随路由阶段变化，不做假计时。
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { bootProgress } from '@/composables/useBootProgress'

const elapsedSeconds = ref(0)
let timer = 0

const hint = computed(() =>
  bootProgress.isDev
    ? '首次启动 Vite 需要预构建依赖，通常 10–20 秒；之后会明显更快。'
    : '词库与学习数据都在本机读取，不上传。',
)

onMounted(() => {
  timer = window.setInterval(() => {
    elapsedSeconds.value = Math.floor((Date.now() - bootProgress.startedAt) / 1000)
  }, 1000)
})

onBeforeUnmount(() => {
  if (timer) window.clearInterval(timer)
})
</script>

<template>
  <div v-if="bootProgress.active" class="boot-overlay" role="status" aria-live="polite">
    <div class="boot-panel">
      <div class="boot-brand">
        <span class="boot-mark" aria-hidden="true">P</span>
        <div>
          <p class="boot-name">Picto</p>
          <p class="boot-tagline">一词一景 · 雅思词汇</p>
        </div>
      </div>

      <p class="boot-label">{{ bootProgress.label }}</p>
      <div
        class="boot-track"
        role="progressbar"
        :aria-valuenow="bootProgress.percent"
        aria-valuemin="0"
        aria-valuemax="100"
        :aria-label="bootProgress.label"
      >
        <div class="boot-bar" :style="{ width: `${bootProgress.percent}%` }" />
      </div>
      <div class="boot-meta">
        <span class="font-mono tabular-nums">{{ bootProgress.percent }}%</span>
        <span>{{ bootProgress.detail }}</span>
      </div>

      <p class="boot-hint">{{ hint }}</p>
      <p v-if="elapsedSeconds >= 3" class="boot-elapsed">已等待 {{ elapsedSeconds }} 秒</p>
    </div>
  </div>
</template>

<style scoped>
.boot-overlay {
  position: fixed;
  inset: 0;
  z-index: 100;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  background: var(--c-bg);
}

.boot-panel {
  width: min(420px, 100%);
}

.boot-brand {
  display: flex;
  align-items: center;
  gap: 14px;
  margin-bottom: 28px;
}

.boot-mark {
  display: grid;
  place-items: center;
  width: 52px;
  height: 52px;
  border-radius: 14px;
  background: var(--c-primary-fill);
  color: var(--c-on-primary);
  font-size: 26px;
  font-weight: 700;
  line-height: 1;
}

.boot-name {
  color: var(--c-text);
  font-size: 22px;
  font-weight: 700;
  letter-spacing: 0.04em;
}

.boot-tagline {
  margin-top: 2px;
  color: var(--c-text-muted);
  font-size: 12px;
}

.boot-label {
  margin-bottom: 10px;
  color: var(--c-text);
  font-size: 14px;
  font-weight: 600;
}

.boot-track {
  height: 4px;
  overflow: hidden;
  border-radius: 999px;
  background: var(--c-surface-muted);
}

.boot-bar {
  height: 100%;
  border-radius: inherit;
  background: var(--c-primary);
  transition: width 320ms ease;
}

.boot-meta {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  margin-top: 10px;
  color: var(--c-text-muted);
  font-size: 12px;
}

.boot-hint {
  margin-top: 22px;
  color: var(--c-text-muted);
  font-size: 12px;
  line-height: 1.7;
}

.boot-elapsed {
  margin-top: 6px;
  color: var(--c-warn);
  font-size: 12px;
}

@media (prefers-reduced-motion: reduce) {
  .boot-bar {
    transition: none;
  }
}
</style>
