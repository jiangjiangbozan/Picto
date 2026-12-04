<script setup lang="ts">
// 应用外壳：品牌头 + 主题切换 + 路由出口。
// 颜色一律走语义 CSS 变量（uno.config.ts 映射），不在此写死色值。
// 挂载时启动本地文件夹自动备份调度（仅当用户已绑定文件夹且开启自动保存时生效）。
import { onMounted, ref } from 'vue'
import { RouterLink, RouterView } from 'vue-router'
import { currentTheme, setThemePreference } from '@/utils/theme'
import { folderSyncService } from '@/services/folderSyncService'

const theme = ref<'light' | 'dark'>(currentTheme())

function onToggleTheme(): void {
  const next = theme.value === 'dark' ? 'light' : 'dark'
  setThemePreference(next)
  theme.value = next
}

onMounted(() => {
  folderSyncService.startAutoSave()
})
</script>

<template>
  <div class="min-h-full flex flex-col">
    <header class="sticky top-0 z-10 flex items-center justify-between border-b border-border bg-surface px-4 py-3">
      <RouterLink to="/" class="flex items-baseline gap-2 no-underline text-text">
        <span class="text-lg font-bold tracking-wide">Picto</span>
        <span class="text-sm text-muted">一词一景</span>
      </RouterLink>
      <div class="flex items-center gap-2">
        <RouterLink
          to="/notebook"
          class="rounded-lg border border-border bg-surface-muted px-3 py-1.5 text-sm text-text no-underline transition-colors duration-200"
        >
          生词本
        </RouterLink>
        <RouterLink
          to="/settings"
          class="rounded-lg border border-border bg-surface-muted px-3 py-1.5 text-sm text-text no-underline transition-colors duration-200"
        >
          设置
        </RouterLink>
        <button
          type="button"
          class="rounded-lg border border-border bg-surface-muted px-3 py-1.5 text-sm text-text transition-colors duration-200"
          :aria-label="theme === 'dark' ? '切换到浅色模式' : '切换到深色模式'"
          @click="onToggleTheme"
        >
          {{ theme === 'dark' ? '深色' : '浅色' }}
        </button>
      </div>
    </header>

    <main class="mx-auto w-full max-w-2xl flex-1 px-4 py-6">
      <RouterView />
    </main>
  </div>
</template>
