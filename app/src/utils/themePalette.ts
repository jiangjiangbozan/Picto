/*
 * 网站主题色：8 套配色，每套同时提供浅色与深色两套映射。
 * 「现代东方书院」体系：纸墨基底全站统一（main.css 的 --c-bg/surface/text 族），
 * palette 只切换主色「颜料」；本文件只负责选择、持久化与首屏应用。
 * 选色依据 WCAG 2.2 AA：正文与背景 ≥ 7:1，辅助文字与主色 ≥ 4.5:1，
 * 主色填充上的文字 ≥ 4.5:1；浅色用深一档主色，深色用浅一档主色。
 */

/** 主题色标识：存 localStorage，值一旦发布不可改名。 */
export type ThemePaletteId =
  | 'fresh-green'
  | 'serene-blue'
  | 'soft-violet'
  | 'mint-teal'
  | 'charcoal'
  | 'orange'
  | 'rose'
  | 'amber'

/** 主题选择卡需要的展示信息；实际页面颜色以 main.css 的变量为准。 */
export interface ThemePaletteOption {
  id: ThemePaletteId
  label: string
  description: string
  light: {
    bg: string
    primary: string
  }
  dark: {
    bg: string
    primary: string
  }
}

export const DEFAULT_THEME_PALETTE: ThemePaletteId = 'fresh-green'

export const THEME_PALETTES: readonly ThemePaletteOption[] = [
  {
    id: 'fresh-green',
    label: '黛青',
    description: '默认配色，宋画青绿，沉静专注，适合长时间学习',
    light: { bg: '#F4F1E8', primary: '#31594C' },
    dark: { bg: '#151E1B', primary: '#91B5A0' },
  },
  {
    id: 'serene-blue',
    label: '湖蓝',
    description: '烟波浩渺的湖水蓝，冷静克制，阅读时干扰最少',
    light: { bg: '#F4F1E8', primary: '#3A6478' },
    dark: { bg: '#151E1B', primary: '#93B7C9' },
  },
  {
    id: 'soft-violet',
    label: '紫藤',
    description: '低饱和紫藤调，柔和但不失层次',
    light: { bg: '#F4F1E8', primary: '#6A5B85' },
    dark: { bg: '#151E1B', primary: '#B3A6CE' },
  },
  {
    id: 'mint-teal',
    label: '青瓷',
    description: '青瓷釉色，清爽通透的冷调',
    light: { bg: '#F4F1E8', primary: '#4E7D74' },
    dark: { bg: '#151E1B', primary: '#8FC0B5' },
  },
  {
    id: 'charcoal',
    label: '玄墨',
    description: '近乎无彩的墨色，让内容成为主角',
    light: { bg: '#F4F1E8', primary: '#3F4640' },
    dark: { bg: '#151E1B', primary: '#D8D5C8' },
  },
  {
    id: 'orange',
    label: '赭石',
    description: '赭石暖调，有行动感，适合强调推进',
    light: { bg: '#F4F1E8', primary: '#A85B32' },
    dark: { bg: '#151E1B', primary: '#D9A273' },
  },
  {
    id: 'rose',
    label: '胭脂',
    description: '胭脂红调，优雅鲜明，晚间使用也不刺眼',
    light: { bg: '#F4F1E8', primary: '#A8445A' },
    dark: { bg: '#151E1B', primary: '#D695A5' },
  },
  {
    id: 'amber',
    label: '金棕',
    description: '温暖复古的金棕调，低饱和更耐看',
    light: { bg: '#F4F1E8', primary: '#AD8953' },
    dark: { bg: '#151E1B', primary: '#C4A573' },
  },
] as const

const STORAGE_KEY = 'picto-palette'
const PALETTE_IDS = new Set<string>(THEME_PALETTES.map((palette) => palette.id))

function isPaletteId(value: string | null): value is ThemePaletteId {
  return value !== null && PALETTE_IDS.has(value)
}

/** 读取已保存的主题色；非法、未设置或存储不可用时回默认清新绿。 */
export function getThemePalette(): ThemePaletteId {
  let stored: string | null = null
  try {
    stored = localStorage.getItem(STORAGE_KEY)
  } catch {
    // 浏览器禁用存储时仍要能启动，只是无法记住选择。
  }
  return isPaletteId(stored) ? stored : DEFAULT_THEME_PALETTE
}

/** 切换主题色：先落 localStorage，再把 data-palette 写到 <html>，CSS 变量随之切换。 */
export function setThemePalette(palette: ThemePaletteId): void {
  try {
    localStorage.setItem(STORAGE_KEY, palette)
  } catch {
    // 存储不可用不阻塞换色，本次会话内仍立即生效。
  }
  applyThemePalette(palette)
}

/** 只应用不持久化：首屏初始化与测试用。 */
export function applyThemePalette(palette: ThemePaletteId): void {
  document.documentElement.dataset.palette = palette
  syncThemeColorMeta(palette)
}

/** 浏览器地址栏/状态栏颜色跟随当前主题色与明暗模式。 */
export function syncThemeColorMeta(palette: ThemePaletteId = getThemePalette()): void {
  const option = THEME_PALETTES.find((item) => item.id === palette)
  if (!option) return
  const dark = document.documentElement.classList.contains('dark')
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', dark ? option.dark.bg : option.light.bg)
}

/** 首屏挂载前调用，避免先闪默认绿色再切到用户选择的配色。 */
export function initThemePalette(): void {
  applyThemePalette(getThemePalette())
}
