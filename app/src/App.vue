<script setup lang="ts">
// 应用外壳：品牌头 + 主题切换 + 路由出口。
// 颜色一律走语义 CSS 变量（uno.config.ts 映射），不在此写死色值。
// 挂载时启动本地文件夹自动备份调度（仅当用户已绑定文件夹且开启自动保存时生效）。
// Element Plus 全局中文 locale：组件内置文案（分页、确认框等）显示中文。
import { Collection, Moon, Setting, Sunny } from '@element-plus/icons-vue'
import { ElButton, ElConfigProvider } from 'element-plus'
import zhCn from 'element-plus/es/locale/lang/zh-cn'
import { onMounted, ref } from 'vue'
import { RouterLink, RouterView } from 'vue-router'
import { folderSyncService } from '@/services/folderSyncService'
import { currentTheme, setThemePreference } from '@/utils/theme'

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
  <el-config-provider :locale="zhCn">
    <div class="min-h-full flex flex-col">
      <header class="sticky top-0 z-10 flex items-center justify-between border-b border-border bg-surface px-4 py-3">
        <RouterLink to="/" class="flex items-baseline gap-2 no-underline text-text">
          <span class="text-lg font-bold tracking-wide">Picto</span>
          <span class="text-sm text-muted">一词一景</span>
        </RouterLink>
        <div class="flex items-center gap-2">
          <RouterLink to="/notebook" class="no-underline">
            <el-button :icon="Collection">生词本</el-button>
          </RouterLink>
          <RouterLink to="/settings" class="no-underline">
            <el-button :icon="Setting">设置</el-button>
          </RouterLink>
          <el-button
            :icon="theme === 'dark' ? Sunny : Moon"
            :aria-label="theme === 'dark' ? '切换到浅色模式' : '切换到深色模式'"
            @click="onToggleTheme"
          >
            {{ theme === 'dark' ? '浅色' : '深色' }}
          </el-button>
        </div>
      </header>

      <main class="mx-auto w-full max-w-2xl flex-1 px-4 py-6">
        <RouterView />
      </main>
    </div>
  </el-config-provider>
</template>
