<script setup lang="ts">
// 应用外壳：品牌头 + 全局导航 + 主题切换 + 路由出口。
// 颜色一律走语义 CSS 变量（uno.config.ts 映射），不在此写死色值。
// 挂载时启动本地文件夹自动备份调度（仅当用户已绑定文件夹且开启自动保存时生效）。
// 词书词条目录预热：导入过词书时把词条载入内存索引（幂等、后台执行，不阻塞首屏）。
import { Collection, Headset, HomeFilled, Memo, Moon, Reading, Setting, Sunny, Switch, TrendCharts } from '@element-plus/icons-vue'
import { ElButton, ElConfigProvider, ElIcon } from 'element-plus'
import zhCn from 'element-plus/es/locale/lang/zh-cn'
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { RouterLink, RouterView, useRoute } from 'vue-router'
import BootOverlay from '@/components/BootOverlay.vue'
import { ensureEntryCatalog } from '@/services/entryCatalog'
import { folderSyncService } from '@/services/folderSyncService'
import { reminderService } from '@/services/reminderService'
import { runWhenIdle } from '@/utils/idle'
import { currentTheme, setThemePreference, THEME_CHANGE_EVENT } from '@/utils/theme'

const theme = ref<'light' | 'dark'>(currentTheme())

/** 全局导航项：覆盖高频功能，其余入口保留在各页面内。 */
const NAV_ITEMS = [
  { path: '/', label: '首页', icon: HomeFilled },
  { path: '/words', label: '词书', icon: Reading },
  { path: '/synonym', label: '同义替换', icon: Switch },
  { path: '/library', label: '资料库', icon: Headset },
  { path: '/exam', label: '机考模拟', icon: Memo },
  { path: '/stats', label: '统计', icon: TrendCharts },
  { path: '/notebook', label: '生词本', icon: Collection },
] as const

// 雅思机考模拟需要接近真实机考的宽度（阅读左右分屏、底部答题卡），
// 仅在 /exam 路由放宽主内容区，其余页面保持阅读友好的窄栏。
const route = useRoute()
const isExamRoute = computed(() => route.path.startsWith('/exam'))

function isActive(path: string): boolean {
  if (path === '/') return route.path === '/'
  return route.path === path || route.path.startsWith(`${path}/`)
}

function onToggleTheme(): void {
  const next = theme.value === 'dark' ? 'light' : 'dark'
  setThemePreference(next)
  theme.value = next
}

/** 设置页的浅/深色预览按钮也会改全局主题，顶栏图标要跟着变。 */
function onThemeChange(event: Event): void {
  const detail = (event as CustomEvent<{ theme: 'light' | 'dark' }>).detail
  theme.value = detail.theme
}

onMounted(() => {
  window.addEventListener(THEME_CHANGE_EVENT, onThemeChange)
  folderSyncService.startAutoSave()
  // 到期提醒：开关开启且权限有效时恢复本地通知检查循环（15 分钟一次）。
  runWhenIdle(() => {
    void reminderService.resumeIfEnabled().catch((error: unknown) => {
      console.warn('到期提醒恢复失败：', error)
    })
  }, 3500)
  // 词书种子自动导入（幂等）+ 词条目录预热放到首屏空闲后：
  // 首次启动要写 1.7 万条词书词条，若与首页查询抢主线程，会把可交互时间拖到十几秒。
  runWhenIdle(() => {
    import('@/services/seedImportService')
      .then(({ seedImportService }) => seedImportService.importSeedsIfNeeded())
      .then(() => ensureEntryCatalog())
      .catch((error: unknown) => {
        console.warn('词书种子导入失败，词书页可能缺少内置 8000/9400 词书：', error)
      })
  }, 2500)
  // 资料库自动同步：已绑定资料文件夹且权限有效时，后台增量导入新文件。
  runWhenIdle(() => {
    import('@/services/librarySyncService')
      .then(({ librarySyncService }) => librarySyncService.autoSyncIfGranted())
      .catch((error: unknown) => {
        console.warn('资料库自动同步失败：', error)
      })
  }, 4000)
})

onBeforeUnmount(() => {
  window.removeEventListener(THEME_CHANGE_EVENT, onThemeChange)
})
</script>

<template>
  <el-config-provider :locale="zhCn">
    <BootOverlay />
    <div class="min-h-full flex flex-col">
      <!-- 顶栏：毛玻璃纸面（Liquid Glass 内高光 + 1px 内描边），sticky 悬浮 -->
      <header
        class="sticky top-0 z-30 border-b border-border bg-surface/80 backdrop-blur-md"
        style="box-shadow: var(--shadow-inset), var(--shadow-xs); -webkit-backdrop-filter: blur(12px)"
      >
        <div class="mx-auto flex h-14 w-full max-w-[1240px] items-center gap-4 px-6">
          <RouterLink to="/" class="flex items-baseline gap-2 no-underline text-text">
            <span class="type-word text-lg tracking-wide">Picto</span>
            <span class="type-eyebrow hidden sm:inline">一词一景</span>
          </RouterLink>

          <nav class="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto" aria-label="全局导航">
            <RouterLink
              v-for="item in NAV_ITEMS"
              :key="item.path"
              :to="item.path"
              class="app-nav-link flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-1.5 text-sm no-underline transition-colors"
              :class="isActive(item.path) ? 'border-primary font-semibold text-primary' : 'border-transparent text-muted hover:border-divider hover:text-text'"
            >
              <el-icon :size="15"><component :is="item.icon" /></el-icon>
              {{ item.label }}
            </RouterLink>
          </nav>

          <div class="flex shrink-0 items-center gap-1.5">
            <RouterLink to="/settings" class="no-underline">
              <el-button :icon="Setting" text aria-label="设置" />
            </RouterLink>
            <el-button
              :icon="theme === 'dark' ? Sunny : Moon"
              text
              :aria-label="theme === 'dark' ? '切换到浅色模式' : '切换到深色模式'"
              @click="onToggleTheme"
            />
          </div>
        </div>
      </header>

      <main
        class="mx-auto w-full flex-1 px-6 py-8"
        :class="isExamRoute ? 'max-w-[1400px]' : 'max-w-[1240px]'"
      >
        <!-- 路由切换动效：展卷淡入 + 上移（reduced-motion 自动降级） -->
        <RouterView v-slot="{ Component }">
          <Transition name="page" mode="out-in" appear>
            <component :is="Component" />
          </Transition>
        </RouterView>
      </main>
    </div>
  </el-config-provider>
</template>
