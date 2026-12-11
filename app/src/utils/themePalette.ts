/*
 * 网站主题色：8 套配色，每套同时提供浅色与深色两套映射。
 * 色值全部按角色定义（背景 / 表面 / 正文 / 辅助文字 / 主色 / 主色填充），
 * 组件只消费 main.css 的 --c-* 语义变量；本文件只负责选择、持久化与首屏应用。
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
    label: '清新绿',
    description: '默认配色，自然、专注，适合长时间学习',
    light: { bg: '#F5F8F6', primary: '#047857' },
    dark: { bg: '#0C1512', primary: '#34C98E' },
  },
  {
    id: 'serene-blue',
    label: '静谧蓝',
    description: '冷静克制，阅读时干扰最少',
    light: { bg: '#F4F7FB', primary: '#1D4ED8' },
    dark: { bg: '#0A111C', primary: '#93C5FD' },
  },
  {
    id: 'soft-violet',
    label: '柔紫',
    description: '低饱和紫调，柔和但不失层次',
    light: { bg: '#F7F5FC', primary: '#6D28D9' },
    dark: { bg: '#0F0C18', primary: '#C4B5FD' },
  },
  {
    id: 'mint-teal',
    label: '薄荷青',
    description: '清爽通透的冷调青绿',
    light: { bg: '#F2F9F7', primary: '#0F766E' },
    dark: { bg: '#071513', primary: '#5EEAD4' },
  },
  {
    id: 'charcoal',
    label: '炭灰极简',
    description: '近乎无彩色，让内容成为主角',
    light: { bg: '#FAFAFA', primary: '#3F3F46' },
    dark: { bg: '#09090B', primary: '#E4E4E7' },
  },
  {
    id: 'orange',
    label: '橙',
    description: '温暖、有行动感，适合强调推进',
    light: { bg: '#FDF7F2', primary: '#C2410C' },
    dark: { bg: '#150D08', primary: '#FDBA74' },
  },
  {
    id: 'rose',
    label: '玫瑰红',
    description: '优雅鲜明，晚间使用也不刺眼',
    light: { bg: '#FDF5F7', primary: '#BE123C' },
    dark: { bg: '#160A0D', primary: '#FDA4AF' },
  },
  {
    id: 'amber',
    label: '琥珀金',
    description: '温暖复古的金棕调，低饱和更耐看',
    light: { bg: '#FDF9F1', primary: '#B45309' },
    dark: { bg: '#150F06', primary: '#FCD34D' },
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
