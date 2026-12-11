// 主题偏好管理：'light' | 'dark' | 'system'。
// 主题是首屏必须同步读取的极少量偏好，按 PRD 9.2 放 localStorage，不放 IndexedDB。
// 切换只操作 <html> 的 dark 类，颜色本身由 main.css 的语义变量提供。
import { syncThemeColorMeta } from './themePalette'

const STORAGE_KEY = 'picto-theme'

/** 主题切换事件：设置页与顶栏各自持有响应式状态，靠事件保持同步。 */
export const THEME_CHANGE_EVENT = 'picto-theme-change'

export type ThemePreference = 'light' | 'dark' | 'system'

const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)')

export function getThemePreference(): ThemePreference {
  let stored: string | null = null
  try {
    stored = localStorage.getItem(STORAGE_KEY)
  } catch {
    // 存储不可用时按系统主题启动，避免整页白屏。
  }
  if (stored === 'light' || stored === 'dark' || stored === 'system') return stored
  return 'system'
}

export function setThemePreference(preference: ThemePreference): void {
  try {
    localStorage.setItem(STORAGE_KEY, preference)
  } catch {
    // 存储不可用不阻塞切主题，本次会话内仍立即生效。
  }
  applyTheme(preference)
}

export function currentTheme(): 'light' | 'dark' {
  return document.documentElement.classList.contains('dark') ? 'dark' : 'light'
}

/**
 * 初始化主题：按偏好设置 dark 类；偏好为 system 时跟随系统并监听变化。
 * 返回取消监听的函数，供测试或整页卸载时清理。
 */
export function initTheme(): () => void {
  const preference = getThemePreference()
  applyTheme(preference)
  const onChange = (): void => {
    if (getThemePreference() === 'system') applyTheme('system')
  }
  mediaQuery.addEventListener('change', onChange)
  return () => mediaQuery.removeEventListener('change', onChange)
}

function applyTheme(preference: ThemePreference): void {
  const useDark = preference === 'dark' || (preference === 'system' && mediaQuery.matches)
  document.documentElement.classList.toggle('dark', useDark)
  syncThemeColorMeta()
  window.dispatchEvent(new CustomEvent(THEME_CHANGE_EVENT, { detail: { theme: useDark ? 'dark' : 'light' } }))
}
