<script setup lang="ts">
// 设置页「主题色」：8 套配色即时切换、即时预览，选择写入 localStorage。
// 每套配色都同时提供浅色与深色映射；预览面板跟随当前模式，也可在面板内直接切换。
import { Check } from '@element-plus/icons-vue'
import { ElButton, ElIcon } from 'element-plus'
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { currentTheme, setThemePreference, THEME_CHANGE_EVENT } from '@/utils/theme'
import {
  DEFAULT_THEME_PALETTE,
  getThemePalette,
  setThemePalette,
  THEME_PALETTES,
  type ThemePaletteId,
} from '@/utils/themePalette'

const selected = ref<ThemePaletteId>(getThemePalette())
const mode = ref<'light' | 'dark'>(currentTheme())

function onSelect(id: ThemePaletteId): void {
  selected.value = id
  setThemePalette(id)
}

/** 预览按钮直接切全局明暗模式，设置页与顶栏图标同步更新。 */
function onPreviewMode(next: 'light' | 'dark'): void {
  setThemePreference(next)
  mode.value = next
}

function onThemeChange(event: Event): void {
  const detail = (event as CustomEvent<{ theme: 'light' | 'dark' }>).detail
  mode.value = detail.theme
}

onMounted(() => window.addEventListener(THEME_CHANGE_EVENT, onThemeChange))
onBeforeUnmount(() => window.removeEventListener(THEME_CHANGE_EVENT, onThemeChange))
</script>

<template>
  <section class="rounded-card border border-border bg-surface p-5">
    <div class="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 class="mb-1 text-base font-semibold">主题色</h2>
        <p class="text-sm text-muted">选择后立即生效并保存；每套配色都同时适配浅色与深色模式。</p>
      </div>
      <el-button text type="primary" @click="onSelect(DEFAULT_THEME_PALETTE)">恢复默认</el-button>
    </div>

    <div class="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4" role="group" aria-label="主题色">
      <button
        v-for="palette in THEME_PALETTES"
        :key="palette.id"
        type="button"
        :aria-pressed="selected === palette.id"
        class="rounded-control border p-3 text-left transition-colors"
        :class="selected === palette.id
          ? 'border-primary bg-primary-soft'
          : 'border-border bg-surface hover:border-primary/40 hover:bg-surface-muted'"
        @click="onSelect(palette.id)"
      >
        <span class="flex h-12 overflow-hidden rounded-control border border-border" aria-hidden="true">
          <span class="relative flex-1" :style="{ backgroundColor: palette.light.bg }">
            <span class="absolute left-2 top-2 h-4 w-4 rounded-full" :style="{ backgroundColor: palette.light.primary }" />
            <span class="absolute bottom-2 right-2 rounded-full bg-white/80 px-1 text-[9px] font-medium text-black/70">浅</span>
          </span>
          <span class="relative flex-1" :style="{ backgroundColor: palette.dark.bg }">
            <span class="absolute left-2 top-2 h-4 w-4 rounded-full" :style="{ backgroundColor: palette.dark.primary }" />
            <span class="absolute bottom-2 right-2 rounded-full bg-black/40 px-1 text-[9px] font-medium text-white/80">深</span>
          </span>
        </span>
        <span class="mt-2 flex items-center justify-between gap-2">
          <span class="text-sm font-semibold text-text">{{ palette.label }}</span>
          <el-icon v-if="selected === palette.id" class="text-primary"><Check /></el-icon>
        </span>
        <span class="mt-0.5 block text-xs leading-5 text-muted">{{ palette.description }}</span>
      </button>
    </div>

    <div class="mt-5 rounded-control border border-border bg-bg p-4">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <span class="text-sm font-semibold text-text">实时预览</span>
        <div class="flex items-center gap-2">
          <span class="text-xs text-muted">当前：{{ mode === 'dark' ? '深色' : '浅色' }}</span>
          <el-button size="small" :type="mode === 'light' ? 'primary' : undefined" :aria-pressed="mode === 'light'" @click="onPreviewMode('light')">浅色</el-button>
          <el-button size="small" :type="mode === 'dark' ? 'primary' : undefined" :aria-pressed="mode === 'dark'" @click="onPreviewMode('dark')">深色</el-button>
        </div>
      </div>

      <div class="mt-3 grid gap-3 sm:grid-cols-2" aria-hidden="true">
        <div class="rounded-control border border-border bg-surface p-3">
          <p class="text-xs font-medium text-muted">今日学习</p>
          <p class="mt-1 text-base font-bold text-text">abandon</p>
          <p class="text-sm text-text">v. 放弃；抛弃</p>
          <p class="mt-1 text-xs text-muted">The crew abandoned the sinking ship.</p>
          <div class="mt-3 flex flex-wrap items-center gap-2">
            <span class="inline-flex items-center rounded-control bg-primary-fill px-3 py-1.5 text-xs font-medium text-on-primary">开始学习</span>
            <span class="inline-flex items-center rounded-full bg-primary-soft px-2 py-1 text-xs font-medium text-primary">场景记忆</span>
            <span class="text-xs text-primary underline underline-offset-2">查看词条</span>
          </div>
          <div class="mt-3">
            <div class="flex justify-between text-[11px] text-muted">
              <span>今日进度</span><span>7 / 20</span>
            </div>
            <div class="mt-1 h-1.5 rounded-full bg-surface-muted">
              <div class="h-full w-[35%] rounded-full bg-primary-fill" />
            </div>
          </div>
        </div>

        <div class="rounded-control border border-border bg-surface p-3">
          <div class="flex items-center justify-between gap-2">
            <p class="text-sm font-semibold text-text">本周概览</p>
            <span class="rounded-full bg-success-soft px-2 py-0.5 text-[11px] font-medium text-success">连续 12 天</span>
          </div>
          <div class="mt-2 flex items-end gap-2">
            <span class="text-2xl font-bold leading-none text-text">328</span>
            <span class="pb-0.5 text-xs text-muted">词 · 本周</span>
          </div>
          <p class="mt-1 text-xs text-muted">正确率 86% · 比上周多 42 词</p>
          <div class="mt-3 flex items-center gap-2">
            <span class="rounded-control border border-border px-3 py-1.5 text-xs text-text">查看统计</span>
            <span class="text-xs font-medium text-primary">继续学习 →</span>
          </div>
        </div>
      </div>

      <p class="mt-3 text-xs text-muted">
        所有配色均通过 WCAG AA 对比度校验：正文与背景 ≥ 7:1，辅助文字、主色文字与实心按钮 ≥ 4.5:1；
        换主题只改变品牌色与中性色，成功、警告、危险保持固定语义，避免误读。
      </p>
    </div>
  </section>
</template>
