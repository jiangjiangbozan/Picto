import { defineConfig, presetWind3 } from 'unocss'

// Picto 全局原子样式配置。
// 颜色一律映射到 main.css 里的语义 CSS 变量，业务组件不写死色值（general-agents 10.1）；
// dark 通过 <html class="dark"> 切换，浅色/深色两套主题必须同时可用（general-agents 10.2）。
export default defineConfig({
  presets: [presetWind3({ dark: 'class' })],
  theme: {
    colors: {
      bg: 'var(--c-bg)',
      surface: 'var(--c-surface)',
      'surface-muted': 'var(--c-surface-muted)',
      border: 'var(--c-border)',
      text: 'var(--c-text)',
      muted: 'var(--c-text-muted)',
      primary: 'var(--c-primary)',
      'primary-hover': 'var(--c-primary-hover)',
      'primary-soft': 'var(--c-primary-soft)',
      danger: 'var(--c-danger)',
      'danger-soft': 'var(--c-danger-soft)',
      warn: 'var(--c-warn)',
      success: 'var(--c-success)',
    },
  },
})
